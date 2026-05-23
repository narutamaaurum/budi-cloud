import { type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clientIp,
  hashKey,
  rateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";
import {
  buildRollupRows,
  buildSessionRows,
  buildWindowRows,
  buildTagRollupRows,
  summarizeEnvelope,
  validateIngestMetrics,
  type IngestDailyRollup,
  type IngestSessionSummary,
  type IngestWindowSummary,
  type IngestTagRollup,
} from "@/app/api/v1/ingest/rows";

// Max body size 1 MiB (daemon sync contract)
const MAX_BODY_BYTES = 1024 * 1024;

// Per-key/per-IP rate limit.
// Daemon ships hourly by default plus retries, so 60/min comfortably covers a healthy fleet
// while still catching a runaway loop. Bumping this requires re-checking
// the daily_rollups insert pressure, not just a one-line edit.
const RATE_LIMIT = { limit: 60, windowSeconds: 60 } as const;

const SUPPORTED_SCHEMA_VERSIONS = new Set([5]);

// Cap the stored label so a malformed envelope can't flood the devices table.
// 128 chars is comfortably above any sane hostname or user-chosen nickname.
const MAX_LABEL_LENGTH = 128;

// Per-workspace cap on auto-registered devices. The daemon ships one device
// row per machine, and even prolific workspaces sit comfortably under this.
// The cap exists to make device-id squatting economically
// uninteresting: an attacker with a valid key can't pre-register an
// unbounded list of guessed ids.
const MAX_DEVICES_PER_WORKSPACE = 50;

// Accept any RFC-9562 UUID (versions 1–8, including v4/v7 the daemon ships).
// Rejecting non-UUID ids closes the device-id squatting vector: a caller can
// no longer auto-register an arbitrary, predictable string under their
// workspace.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface SyncEnvelope {
  schema_version: number;
  device_id: string;
  workspace_id: string;
  synced_at: string;
  // User-controlled display name for this device. Daemon default is the OS
  // hostname, but the user can override (or blank) via `cloud.toml` — so this
  // is treated as an opaque string, not PII the cloud mandates. See the
  // privacy contract (no PII beyond org membership) and the paired daemon ticket.
  label?: string | null;
  payload: {
    daily_rollups: IngestDailyRollup[];
    session_summaries: IngestSessionSummary[];
    window_summaries?: IngestWindowSummary[];
    tag_rollups?: IngestTagRollup[];
  };
}

/**
 * Interpret the envelope's `label` field:
 *   - present but non-string / null: explicit clear → store `null`.
 *   - empty / whitespace-only: explicit clear → store `null`.
 *   - non-empty string: trim + cap at MAX_LABEL_LENGTH, store that.
 *
 * Returning `undefined` signals "no update"; `null` or a string signals a
 * write (so an empty or explicit-null envelope entry clears a stale label).
 */
function normalizeLabel(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, MAX_LABEL_LENGTH);
}

/**
 * Authenticate the request via Bearer token.
 * Returns the user row or null if auth fails.
 *
 * When `workspace_id` is set we double-check that the workspace still
 * exists. `deleteWorkspace` cascades through the `users` table, so in the
 * normal path the api_key lookup above already fails. The workspace-
 * existence guard is defense-in-depth: a partial cascade or stale user row
 * pointing at a vanished workspace must not keep landing new rollups under a
 * deleted workspace_id.
 */
async function authenticateApiKey(
  supabase: ReturnType<typeof createAdminClient>,
  authHeader: string | null
) {
  if (!authHeader?.startsWith("Bearer ")) return null;

  const apiKey = authHeader.slice(7);
  if (!apiKey.startsWith("budi_")) return null;

  const { data, error } = await supabase
    .from("users")
    .select("id, workspace_id, role")
    .eq("api_key", apiKey)
    .single();

  if (error || !data) return null;

  if (data.workspace_id) {
    const { data: workspace } = await supabase
      .from("workspaces")
      .select("id")
      .eq("id", data.workspace_id)
      .single();
    if (!workspace) return null;
  }

  return data;
}

/**
 * Validate the sync envelope structure.
 * Returns an error message or null if valid.
 */
function validateEnvelope(body: SyncEnvelope): string | null {
  if (!SUPPORTED_SCHEMA_VERSIONS.has(body.schema_version)) {
    const supported = [...SUPPORTED_SCHEMA_VERSIONS].join(", ");
    return `Unsupported schema_version: ${body.schema_version}. Expected one of: ${supported}.`;
  }
  if (!body.device_id || typeof body.device_id !== "string") {
    return "Missing or invalid device_id";
  }
  if (!UUID_RE.test(body.device_id)) {
    return "device_id must be a UUID";
  }
  if (!body.workspace_id || typeof body.workspace_id !== "string") {
    return "Missing or invalid workspace_id";
  }
  if (!body.payload) {
    return "Missing payload";
  }
  if (!Array.isArray(body.payload.daily_rollups)) {
    return "payload.daily_rollups must be an array";
  }
  if (!Array.isArray(body.payload.session_summaries)) {
    return "payload.session_summaries must be an array";
  }
  if (
    body.payload.window_summaries !== undefined &&
    !Array.isArray(body.payload.window_summaries)
  ) {
    return "payload.window_summaries must be an array";
  }
  if (
    body.payload.tag_rollups !== undefined &&
    !Array.isArray(body.payload.tag_rollups)
  ) {
    return "payload.tag_rollups must be an array";
  }
  // Reject the whole envelope on non-finite or negative numeric metrics
  // so a misbehaving daemon pauses (422 triggers backoff) instead of silently
  // poisoning every aggregate that touches the row for the 90-day window.
  const metricError = validateIngestMetrics(
    body.payload.daily_rollups,
    body.payload.session_summaries,
    body.payload.window_summaries,
    body.payload.tag_rollups
  );
  if (metricError) return metricError;
  return null;
}

/**
 * POST /v1/ingest
 *
 * Receives sync payload from daemon (the daemon sync contract).
 * Auth: Authorization: Bearer budi_<key>
 * Body: sync envelope (schema_version + device_id + workspace_id + payload)
 * UPSERT with deterministic keys.
 */
export async function POST(request: NextRequest) {
  // --- Body size check ---
  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    return Response.json(
      { error: "Request body exceeds 1 MiB limit" },
      { status: 413 }
    );
  }

  // --- Pre-auth IP rate limit ---
  // Apply before the API-key lookup so a brute-force scan against `users.api_key`
  // can't spend our DB budget. A legitimate daemon hits this from a single IP
  // and stays well under the cap.
  const ipLimit = await rateLimit(
    `ingest:ip:${clientIp(request.headers)}`,
    RATE_LIMIT
  );
  if (!ipLimit.success) return rateLimitResponse(ipLimit.retryAfterSeconds);

  // --- Auth ---
  const supabase = createAdminClient();
  const authHeader = request.headers.get("authorization");
  const user = await authenticateApiKey(supabase, authHeader);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // --- Per-key rate limit ---
  // Authoritative limit for the authenticated path. Bucketed on a hash of the
  // key so the raw secret never lands in `rate_limits` rows.
  const keyLimit = await rateLimit(
    `ingest:key:${hashKey(authHeader!.slice(7))}`,
    RATE_LIMIT
  );
  if (!keyLimit.success) return rateLimitResponse(keyLimit.retryAfterSeconds);

  // --- Parse body ---
  let body: SyncEnvelope;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return Response.json(
        { error: "Request body exceeds 1 MiB limit" },
        { status: 413 }
      );
    }
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // --- Validate envelope ---
  const validationError = validateEnvelope(body);
  if (validationError) {
    return Response.json({ error: validationError }, { status: 422 });
  }

  // --- Verify workspace ownership ---
  if (body.workspace_id !== user.workspace_id) {
    return Response.json(
      { error: "workspace_id does not match authenticated user's workspace" },
      { status: 401 }
    );
  }

  // --- Verify device belongs to user's workspace ---
  const { data: device, error: deviceError } = await supabase
    .from("devices")
    .select("id, user_id")
    .eq("id", body.device_id)
    .single();

  const labelUpdate = normalizeLabel(body.label);
  const now = new Date().toISOString();

  let deviceMigratedFrom: string | null = null;
  let deviceJustRegistered = false;

  if (deviceError || !device) {
    // Cap auto-registration per workspace so a single compromised key
    // can't bulk-squat device ids. Counting via a join through `users` keeps
    // the limit at the workspace level — multiple users in the same
    // workspace share the cap. Migrated devices are excluded so a
    // chain of reinstalls doesn't exhaust the cap.
    const { data: workspaceUserIds } = await supabase
      .from("users")
      .select("id")
      .eq("workspace_id", user.workspace_id);
    const userIds = (workspaceUserIds ?? []).map((u) => u.id as string);
    const { count: workspaceDeviceCount } = await supabase
      .from("devices")
      .select("id", { count: "exact", head: true })
      .in("user_id", userIds.length > 0 ? userIds : [user.id])
      .is("migrated_to", null);
    if ((workspaceDeviceCount ?? 0) >= MAX_DEVICES_PER_WORKSPACE) {
      return Response.json(
        {
          error: `Device cap reached: a workspace may auto-register at most ${MAX_DEVICES_PER_WORKSPACE} devices. Contact a manager to release unused ids.`,
        },
        { status: 429 }
      );
    }

    // Before auto-registering, check if this user already has a
    // non-migrated device with the same label. If so, treat this as a
    // device migration: reassign all historical data from the old device to
    // the new one so upserts target existing rows instead of creating
    // duplicates.
    const resolvedLabel = labelUpdate ?? null;
    if (resolvedLabel) {
      const { data: sameLabelDevices } = await supabase
        .from("devices")
        .select("id")
        .eq("user_id", user.id)
        .eq("label", resolvedLabel)
        .is("migrated_to", null)
        .order("last_seen", { ascending: false })
        .limit(1);

      if (sameLabelDevices && sameLabelDevices.length > 0) {
        const oldDeviceId = sameLabelDevices[0].id as string;
        deviceMigratedFrom = oldDeviceId;

        // Register new device first — FK target must exist before
        // reassigning child rows.
        const { error: insertError } = await supabase.from("devices").insert({
          id: body.device_id,
          user_id: user.id,
          first_seen: now,
          last_seen: now,
          label: resolvedLabel,
        });
        if (insertError) {
          console.error("Failed to register device:", insertError);
          return Response.json(
            { error: "Failed to register device" },
            { status: 500 }
          );
        }

        // Reassign all child-table rows from old → new device_id.
        await supabase
          .from("daily_rollups")
          .update({ device_id: body.device_id })
          .eq("device_id", oldDeviceId);
        await supabase
          .from("session_summaries")
          .update({ device_id: body.device_id })
          .eq("device_id", oldDeviceId);
        await supabase
          .from("window_summaries")
          .update({ device_id: body.device_id })
          .eq("device_id", oldDeviceId);
        await supabase
          .from("tag_rollups")
          .update({ device_id: body.device_id })
          .eq("device_id", oldDeviceId);

        // Archive old device so it no longer counts against the cap.
        await supabase
          .from("devices")
          .update({ migrated_to: body.device_id })
          .eq("id", oldDeviceId);

        deviceJustRegistered = true;
      }
    }

    if (!deviceMigratedFrom) {
      // Normal auto-registration path — no same-label device found, or
      // envelope didn't carry a label.
      const { error: insertError } = await supabase.from("devices").insert({
        id: body.device_id,
        user_id: user.id,
        first_seen: now,
        last_seen: now,
        label: resolvedLabel,
      });
      if (insertError) {
        console.error("Failed to register device:", insertError);
        return Response.json(
          { error: "Failed to register device" },
          { status: 500 }
        );
      }
      deviceJustRegistered = true;
    }
  } else {
    // Verify device belongs to a user in the same workspace
    const { data: deviceOwner } = await supabase
      .from("users")
      .select("workspace_id")
      .eq("id", device.user_id)
      .single();

    if (!deviceOwner || deviceOwner.workspace_id !== user.workspace_id) {
      return Response.json(
        { error: "Device does not belong to your workspace" },
        { status: 401 }
      );
    }

    // Update last_seen. Only overwrite `label` when the envelope explicitly
    // carried one — an old daemon (key absent) must not clobber a label that
    // a newer daemon previously set on the same device.
    const patch: { last_seen: string; label?: string | null } = {
      last_seen: now,
    };
    if (labelUpdate !== undefined) patch.label = labelUpdate;
    await supabase.from("devices").update(patch).eq("id", body.device_id);
  }

  // --- UPSERT daily rollups (UPSERT with deterministic keys) ---
  let dailyRollupsUpserted = 0;
  let sessionSummariesUpserted = 0;

  // Build both row sets up front so the response-shape diagnostic can
  // echo the exact `surface` / `provider` values the cloud actually persisted
  // — see `summarizeEnvelope` for why this matters.
  const rollupRows =
    body.payload.daily_rollups.length > 0
      ? buildRollupRows(
          body.device_id,
          body.synced_at,
          body.payload.daily_rollups
        )
      : [];
  const sessionRows =
    body.payload.session_summaries.length > 0
      ? buildSessionRows(
          body.device_id,
          body.synced_at,
          body.payload.session_summaries
        )
      : [];
  const windowRows =
    body.payload.window_summaries && body.payload.window_summaries.length > 0
      ? buildWindowRows(
          body.device_id,
          body.synced_at,
          body.payload.window_summaries
        )
      : [];
  const tagRollupRows =
    body.payload.tag_rollups && body.payload.tag_rollups.length > 0
      ? buildTagRollupRows(
          body.device_id,
          body.synced_at,
          body.payload.tag_rollups
        )
      : [];

  if (rollupRows.length > 0) {
    const { error: rollupError, count } = await supabase
      .from("daily_rollups")
      .upsert(rollupRows, {
        onConflict:
          "device_id,bucket_day,provider,model,repo_id,git_branch,surface,effort",
        count: "exact",
      });

    if (rollupError) {
      console.error("Failed to upsert daily_rollups:", rollupError);
      return Response.json(
        { error: "Failed to store daily rollups" },
        { status: 500 }
      );
    }
    dailyRollupsUpserted = count ?? rollupRows.length;
  }

  // --- UPSERT session summaries (UPSERT with deterministic keys) ---
  // See `buildSessionRows` for the `started_at` coalescing that fixes missing timestamps.
  if (sessionRows.length > 0) {
    const { error: sessionError, count } = await supabase
      .from("session_summaries")
      .upsert(sessionRows, {
        onConflict: "session_id",
        count: "exact",
      });

    if (sessionError) {
      console.error("Failed to upsert session_summaries:", sessionError);
      return Response.json(
        { error: "Failed to store session summaries" },
        { status: 500 }
      );
    }
    sessionSummariesUpserted = count ?? sessionRows.length;
  }

  // --- UPSERT window summaries ---
  let windowSummariesUpserted = 0;
  if (windowRows.length > 0) {
    const { error: windowError, count } = await supabase
      .from("window_summaries")
      .upsert(windowRows, {
        onConflict: "device_id,started_at",
        count: "exact",
      });

    if (windowError) {
      console.error("Failed to upsert window_summaries:", windowError);
      return Response.json(
        { error: "Failed to store window summaries" },
        { status: 500 }
      );
    }
    windowSummariesUpserted = count ?? windowRows.length;
  }

  // --- UPSERT tag rollups ---
  let tagRollupsUpserted = 0;
  if (tagRollupRows.length > 0) {
    const { error: tagError, count } = await supabase
      .from("tag_rollups")
      .upsert(tagRollupRows, {
        onConflict: "device_id,bucket_day,tag_key,tag_value",
        count: "exact",
      });

    if (tagError) {
      console.error("Failed to upsert tag_rollups:", tagError);
      return Response.json(
        { error: "Failed to store tag rollups" },
        { status: 500 }
      );
    }
    tagRollupsUpserted = count ?? tagRollupRows.length;
  }

  // For auto-registered devices, first_seen === last_seen from the same
  // request.  Bump last_seen so computeStatus sees them as "active".
  if (deviceJustRegistered) {
    await supabase
      .from("devices")
      .update({ last_seen: new Date().toISOString() })
      .eq("id", body.device_id);
  }

  // --- Compute watermark: latest fully-synced bucket_day ---
  const { data: watermarkRow } = await supabase
    .from("daily_rollups")
    .select("bucket_day")
    .eq("device_id", body.device_id)
    .order("bucket_day", { ascending: false })
    .limit(1)
    .single();

  const watermark = watermarkRow?.bucket_day ?? null;

  const { surfaces_seen, providers_seen } = summarizeEnvelope(
    rollupRows,
    sessionRows,
    windowRows
  );
  return Response.json({
    accepted: true,
    watermark,
    daily_rollups_upserted: dailyRollupsUpserted,
    session_summaries_upserted: sessionSummariesUpserted,
    window_summaries_upserted: windowSummariesUpserted,
    tag_rollups_upserted: tagRollupsUpserted,
    surfaces_seen,
    providers_seen,
    device_migrated_from: deviceMigratedFrom,
  });
}
