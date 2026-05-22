"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function getAuthenticatedUser() {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) return null;

  const admin = createAdminClient();
  const { data: me } = await admin
    .from("users")
    .select("id, workspace_id, role")
    .eq("id", authUser.id)
    .single();

  return me;
}

async function getWorkspaceUserIds(
  admin: ReturnType<typeof createAdminClient>,
  workspaceId: string
): Promise<string[]> {
  const { data: users } = await admin
    .from("users")
    .select("id")
    .eq("workspace_id", workspaceId);
  return (users ?? []).map((u) => u.id as string);
}

export async function deleteDevice(
  deviceId: string
): Promise<{ error?: string }> {
  const me = await getAuthenticatedUser();
  if (!me?.workspace_id) return { error: "Not authenticated" };

  const admin = createAdminClient();

  const { data: device } = await admin
    .from("devices")
    .select("id, user_id")
    .eq("id", deviceId)
    .single();
  if (!device) return { error: "Device not found" };

  const isOwner = device.user_id === me.id;
  if (!isOwner && me.role !== "manager") {
    return { error: "You can only delete your own devices" };
  }

  if (me.role === "manager" && !isOwner) {
    const workspaceUserIds = await getWorkspaceUserIds(admin, me.workspace_id);
    if (!workspaceUserIds.includes(device.user_id as string)) {
      return { error: "Device does not belong to your workspace" };
    }
  }

  const { error: windowsError } = await admin
    .from("window_summaries")
    .delete()
    .eq("device_id", deviceId);
  if (windowsError) {
    return { error: `Failed to delete device data: ${windowsError.message}` };
  }

  const { error: sessionsError } = await admin
    .from("session_summaries")
    .delete()
    .eq("device_id", deviceId);
  if (sessionsError) {
    return { error: `Failed to delete device data: ${sessionsError.message}` };
  }

  const { error: rollupsError } = await admin
    .from("daily_rollups")
    .delete()
    .eq("device_id", deviceId);
  if (rollupsError) {
    return { error: `Failed to delete device data: ${rollupsError.message}` };
  }

  const { error: deviceError } = await admin
    .from("devices")
    .delete()
    .eq("id", deviceId);
  if (deviceError) {
    return { error: `Failed to delete device: ${deviceError.message}` };
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/devices");
  return {};
}

export async function renameDevice(
  deviceId: string,
  newLabel: string
): Promise<{ error?: string }> {
  const me = await getAuthenticatedUser();
  if (!me?.workspace_id) return { error: "Not authenticated" };

  const label = newLabel.trim();
  if (!label) return { error: "Label cannot be empty" };
  if (label.length > 100) return { error: "Label is too long (max 100 chars)" };

  const admin = createAdminClient();

  const { data: device } = await admin
    .from("devices")
    .select("id, user_id")
    .eq("id", deviceId)
    .single();
  if (!device) return { error: "Device not found" };

  const isOwner = device.user_id === me.id;
  if (!isOwner && me.role !== "manager") {
    return { error: "You can only rename your own devices" };
  }

  if (me.role === "manager" && !isOwner) {
    const workspaceUserIds = await getWorkspaceUserIds(admin, me.workspace_id);
    if (!workspaceUserIds.includes(device.user_id as string)) {
      return { error: "Device does not belong to your workspace" };
    }
  }

  const { error: updateError } = await admin
    .from("devices")
    .update({ label })
    .eq("id", deviceId);
  if (updateError) {
    return { error: `Failed to rename device: ${updateError.message}` };
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/devices");
  return {};
}

export async function mergeDevices(
  sourceDeviceIds: string[],
  targetDeviceId: string
): Promise<{ error?: string }> {
  const me = await getAuthenticatedUser();
  if (!me?.workspace_id) return { error: "Not authenticated" };

  if (sourceDeviceIds.length === 0) {
    return { error: "Select at least one source device to merge" };
  }
  if (sourceDeviceIds.includes(targetDeviceId)) {
    return { error: "Target device cannot also be a source" };
  }

  const admin = createAdminClient();

  const allIds = [targetDeviceId, ...sourceDeviceIds];
  const { data: devices } = await admin
    .from("devices")
    .select("id, user_id")
    .in("id", allIds);

  if (!devices || devices.length !== allIds.length) {
    return { error: "One or more devices not found" };
  }

  const workspaceUserIds = await getWorkspaceUserIds(admin, me.workspace_id);
  for (const d of devices) {
    if (!workspaceUserIds.includes(d.user_id as string)) {
      return { error: "All devices must belong to your workspace" };
    }
  }

  const isAllOwned = devices.every((d) => d.user_id === me.id);
  if (!isAllOwned && me.role !== "manager") {
    return { error: "You can only merge your own devices" };
  }

  for (const sourceId of sourceDeviceIds) {
    const { error: windowsError } = await admin
      .from("window_summaries")
      .update({ device_id: targetDeviceId })
      .eq("device_id", sourceId);
    if (windowsError) {
      return {
        error: `Failed to merge window summaries: ${windowsError.message}`,
      };
    }

    const { error: sessionsError } = await admin
      .from("session_summaries")
      .update({ device_id: targetDeviceId })
      .eq("device_id", sourceId);
    if (sessionsError) {
      return {
        error: `Failed to merge session data: ${sessionsError.message}`,
      };
    }

    const { error: rollupsError } = await admin
      .from("daily_rollups")
      .update({ device_id: targetDeviceId })
      .eq("device_id", sourceId);
    if (rollupsError) {
      return {
        error: `Failed to merge rollup data: ${rollupsError.message}`,
      };
    }

    const { error: migrateError } = await admin
      .from("devices")
      .update({ migrated_to: targetDeviceId })
      .eq("id", sourceId);
    if (migrateError) {
      return {
        error: `Failed to mark device as merged: ${migrateError.message}`,
      };
    }

    const { error: deleteError } = await admin
      .from("devices")
      .delete()
      .eq("id", sourceId);
    if (deleteError) {
      return {
        error: `Failed to remove merged device: ${deleteError.message}`,
      };
    }
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/devices");
  return {};
}
