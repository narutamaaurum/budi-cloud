import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

export type ModelDisplayMap = Map<string, string>;

/**
 * Reverse lookup from wire-model patterns to human-readable display names,
 * built from the `model_aliases` table. Wrapped in React `cache()` so
 * concurrent server-component calls within a single render share one DB
 * round-trip — same pattern as `getVisibleDeviceIds` (#365).
 */
export const getModelDisplayMap = cache(
  async function getModelDisplayMap(): Promise<ModelDisplayMap> {
    const admin = createAdminClient();
    const { data } = await admin
      .from("model_aliases")
      .select("display_name, patterns");

    const map = new Map<string, string>();
    for (const row of data ?? []) {
      const displayName = row.display_name as string;
      for (const pattern of (row.patterns as string[] | null) ?? []) {
        if (pattern) map.set(pattern, displayName);
      }
    }
    return map;
  }
);
