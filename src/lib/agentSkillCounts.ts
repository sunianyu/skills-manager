/**
 * Per-agent skill counts taken from what is ACTUALLY on disk for that agent
 * (fork addition).
 *
 * The sidebar badge used to show only the managed count — for an agent that
 * also reads a shared root (`~/.agents/skills`, e.g. ZCode after M8) that is
 * 1 while its detail page header says 184. Both the sidebar and the global
 * workspace overview now read the same scan through this hook, cached at
 * module level so the scan runs once per refresh instead of once per consumer.
 */
import { useEffect, useMemo, useState } from "react";
import * as api from "./tauri";
import type { ManagedSkill, ToolInfo } from "./tauri";

let cache: Record<string, number> = {};
let generation = 0;

/**
 * @param tools all tools (only installed + enabled ones are scanned)
 * @param managedSkills managed list; a new array (after a deploy / rescan)
 *   triggers a fresh scan so counts follow on-disk changes
 * @returns agent key -> on-disk skill count; agents whose scan failed are
 *   absent, so callers fall back to their managed count
 */
export function useAgentSkillCounts(
  tools: ToolInfo[],
  managedSkills: ManagedSkill[]
): Record<string, number> {
  const keys = useMemo(
    () => tools.filter((t) => t.installed && t.enabled).map((t) => t.key),
    [tools]
  );
  const [counts, setCounts] = useState<Record<string, number>>(cache);

  useEffect(() => {
    if (keys.length === 0) {
      cache = {};
      setCounts({});
      return;
    }
    const id = ++generation;
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        keys.map(async (key) => {
          try {
            const skills = await api.getGlobalLocalSkills(key);
            return [key, skills.length] as const;
          } catch {
            // Keep the managed-count fallback for an agent that fails to scan.
            return [key, null] as const;
          }
        })
      );
      if (cancelled || id !== generation) return;
      const next: Record<string, number> = {};
      for (const [key, count] of entries) {
        if (count !== null) next[key] = count;
      }
      cache = next;
      setCounts(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [keys, managedSkills]);

  return counts;
}
