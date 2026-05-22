import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  type BudiUser,
  type DateRange,
  type ScopeOptions,
  getVisibleDeviceIds,
} from "./types";

export interface TagKey {
  tag_key: string;
  distinct_values: number;
}

export interface TagBreakdownRow {
  tag_value: string;
  message_count: number;
  cost_cents: number;
}

export interface TagTrendRow {
  bucket_day: string;
  tag_value: string;
  message_count: number;
  cost_cents: number;
}

export async function getTagKeys(
  user: BudiUser,
  range: DateRange,
  options?: ScopeOptions
): Promise<TagKey[]> {
  const admin = createAdminClient();
  const deviceIds = await getVisibleDeviceIds(admin, user, options);
  if (deviceIds.length === 0) return [];

  const { data, error } = await admin.rpc("dashboard_tag_keys", {
    p_device_ids: deviceIds,
    p_bucket_from: range.bucketFrom,
    p_bucket_to: range.bucketTo,
  });
  if (error) throw error;

  return (
    (data ?? []) as { tag_key: string; distinct_values: number | string }[]
  ).map((r) => ({
    tag_key: r.tag_key,
    distinct_values: Number(r.distinct_values),
  }));
}

export async function getTagBreakdown(
  user: BudiUser,
  range: DateRange,
  tagKey: string,
  options?: ScopeOptions
): Promise<TagBreakdownRow[]> {
  const admin = createAdminClient();
  const deviceIds = await getVisibleDeviceIds(admin, user, options);
  if (deviceIds.length === 0) return [];

  const { data, error } = await admin.rpc("dashboard_tag_breakdown", {
    p_device_ids: deviceIds,
    p_bucket_from: range.bucketFrom,
    p_bucket_to: range.bucketTo,
    p_tag_key: tagKey,
  });
  if (error) throw error;

  return (
    (data ?? []) as {
      tag_value: string;
      message_count: number | string;
      cost_cents: number | string;
    }[]
  ).map((r) => ({
    tag_value: r.tag_value,
    message_count: Number(r.message_count),
    cost_cents: Number(r.cost_cents),
  }));
}

export async function getTagTrend(
  user: BudiUser,
  range: DateRange,
  tagKey: string,
  options?: ScopeOptions
): Promise<TagTrendRow[]> {
  const admin = createAdminClient();
  const deviceIds = await getVisibleDeviceIds(admin, user, options);
  if (deviceIds.length === 0) return [];

  const { data, error } = await admin.rpc("dashboard_tag_trend", {
    p_device_ids: deviceIds,
    p_bucket_from: range.bucketFrom,
    p_bucket_to: range.bucketTo,
    p_tag_key: tagKey,
  });
  if (error) throw error;

  return (
    (data ?? []) as {
      bucket_day: string;
      tag_value: string;
      message_count: number | string;
      cost_cents: number | string;
    }[]
  )
    .map((r) => ({
      bucket_day: r.bucket_day,
      tag_value: r.tag_value,
      message_count: Number(r.message_count),
      cost_cents: Number(r.cost_cents),
    }))
    .sort((a, b) => a.bucket_day.localeCompare(b.bucket_day));
}
