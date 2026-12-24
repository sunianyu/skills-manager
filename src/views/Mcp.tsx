import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, Server } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { cn, compactHomePath } from "../utils";
import { useApp } from "../context/AppContext";
import { AgentIcon } from "../components/AgentIcon";
import { StatusBanner } from "../components/StatusBanner";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { getErrorMessage } from "../lib/error";
import * as api from "../lib/tauri";
import type { McpAgentStatus, McpListPayload, McpServerSummary } from "../lib/tauri";

/** Fallback label for an agent key the tool list does not know (e.g. before it loads). */
function humanizeAgentKey(key: string) {
  return key
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function transportBadgeClass(transport: string) {
  if (transport === "http" || transport === "sse") {
    return "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300";
  }
  return "border-border-subtle bg-surface-hover text-muted";
}

export function Mcp() {
  const { t } = useTranslation();
  const { tools } = useApp();
  const [payload, setPayload] = useState<McpListPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** `${agent}:${server}` keys with an apply/remove in flight. */
  const [pending, setPending] = useState<Set<string>>(() => new Set());

  const agentName = useCallback(
    (key: string) => tools.find((tool) => tool.key === key)?.display_name ?? humanizeAgentKey(key),
    [tools]
  );

  const load = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);
      try {
        const next = await api.mcpList();
        setPayload(next);
        setLoadError(null);
      } catch (err) {
        setLoadError(getErrorMessage(err, t("common.requestFailed")));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const next = await api.mcpList();
        if (!active) return;
        setPayload(next);
        setLoadError(null);
      } catch (err) {
        if (active) setLoadError(getErrorMessage(err, t("common.requestFailed")));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [t]);

  const setPendingKey = useCallback((key: string, on: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const toggleServer = useCallback(
    async (server: McpServerSummary, agent: McpAgentStatus) => {
      const enable = !server.enabled_agents.includes(agent.agent);
      const pendingKey = `${agent.agent}:${server.name}`;
      setPendingKey(pendingKey, true);
      try {
        const report = enable
          ? await api.mcpApply(agent.agent, [server.name])
          : await api.mcpRemove(agent.agent, [server.name]);
        const vars = { name: server.name, agent: agentName(agent.agent) };
        if (report.missing_in_catalog?.length) {
          toast.error(t("mcp.toast.missing", vars));
        } else if (enable) {
          if (report.added?.length) toast.success(t("mcp.toast.enabled", vars));
          else if (report.updated?.length) toast.success(t("mcp.toast.updated", vars));
          else toast.info(t("mcp.toast.unchanged", vars));
        } else if (report.removed?.length || report.disabled?.length) {
          toast.success(t("mcp.toast.disabled", vars));
        } else {
          toast.info(t("mcp.toast.notPresent", vars));
        }
        await load(false);
      } catch (err) {
        toast.error(getErrorMessage(err, t("common.requestFailed")));
      } finally {
        setPendingKey(pendingKey, false);
      }
    },
    [agentName, load, setPendingKey, t]
  );

  const agents = useMemo(() => payload?.agents ?? [], [payload]);
  const total = payload?.servers.length ?? 0;
  const servers = useMemo(() => {
    const list = payload?.servers ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((server) =>
      [server.name, server.description, server.summary, server.transport, ...server.tags].some((field) =>
        field.toLowerCase().includes(q)
      )
    );
  }, [payload, query]);

  const catalogPath = payload?.catalog_path;
  const catalogMissing = payload?.catalog_exists === false;

  return (
    <div className="app-page">
      <div className="app-page-header flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="app-page-title flex items-center gap-2">
            <Server className="h-4 w-4 text-accent" />
            {t("mcp.title")}
          </h1>
          <p className="app-page-subtitle">{t("mcp.subtitle")}</p>
          {catalogPath ? (
            <p className="mt-1 truncate font-mono text-[11px] text-faint" title={catalogPath}>
              {t("mcp.catalogPath")}: {compactHomePath(catalogPath)}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("mcp.searchPlaceholder")}
              className="app-input w-[200px] pl-9"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            title={t("mcp.refresh")}
            aria-label={t("mcp.refresh")}
            className="app-toolbar-button app-toolbar-button-secondary px-2.5 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {loadError ? (
        <StatusBanner
          compact
          tone="danger"
          title={t("common.loadFailed", { item: t("mcp.title") })}
          description={loadError}
          actionLabel={t("common.retry")}
          onAction={() => void load()}
        />
      ) : null}

      {loading && !payload ? (
        <div className="flex items-center gap-2 py-10 text-[13px] text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("common.loading")}
        </div>
      ) : null}

      {payload ? (
        <>
          <section>
            <h2 className="app-section-title mb-3">{t("mcp.agentsSection")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {agents.map((agent) => {
                const label = agentName(agent.agent);
                return (
                  <div key={agent.agent} className="app-panel flex flex-col gap-1.5 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <AgentIcon
                        agentKey={agent.agent}
                        displayName={label}
                        className="h-5 w-5 shrink-0"
                      />
                      <span className="truncate text-[14px] font-semibold text-primary">{label}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                          agent.exists
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "bg-surface-hover text-muted"
                        )}
                      >
                        {agent.exists ? t("mcp.config.exists") : t("mcp.config.missing")}
                      </span>
                      <span className="ml-auto shrink-0 text-[12px] tabular-nums text-muted">
                        {t("mcp.config.servers", {
                          enabled: agent.enabled.length,
                          total: agent.servers.length,
                        })}
                      </span>
                    </div>
                    <p className="truncate font-mono text-[11px] text-faint" title={agent.config_path}>
                      {compactHomePath(agent.config_path)}
                    </p>
                    {agent.unknown.length > 0 ? (
                      <p className="break-words text-[12px] text-muted">
                        {t("mcp.config.unknown", { names: agent.unknown.join(", ") })}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="app-section-title">{t("mcp.serversSection")}</h2>
              <span className="text-[12px] tabular-nums text-muted">
                {query.trim()
                  ? t("mcp.serverCountFiltered", { shown: servers.length, total })
                  : t("mcp.serverCount", { n: total })}
              </span>
            </div>

            {total === 0 ? (
              <div className="app-panel flex flex-col items-center gap-1.5 px-5 py-10 text-center">
                <Server className="h-5 w-5 text-faint" />
                <p className="text-[14px] font-semibold text-secondary">{t("mcp.emptyTitle")}</p>
                <p className="max-w-[440px] text-[13px] leading-5 text-muted">
                  {catalogMissing ? t("mcp.catalogMissing") : t("mcp.noServers")}
                </p>
              </div>
            ) : servers.length === 0 ? (
              <p className="app-panel px-5 py-6 text-center text-[13px] text-muted">
                {t("mcp.noMatches", { query: query.trim() })}
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {servers.map((server) => (
                  <div key={server.name} className="app-panel">
                    <div className="px-3.5 pb-2.5 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-primary">{server.name}</span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                            transportBadgeClass(server.transport)
                          )}
                        >
                          {t(`mcp.transport.${server.transport}`, { defaultValue: server.transport })}
                        </span>
                        {server.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-surface-hover px-2 py-0.5 text-[11px] font-medium text-muted"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 text-[13px] leading-5 text-secondary">
                        {server.description || "—"}
                      </p>
                      <p className="mt-1 truncate font-mono text-[11px] text-faint" title={server.summary}>
                        {server.summary}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border-faint px-3.5 py-2.5">
                      {agents.map((agent) => {
                        const on = server.enabled_agents.includes(agent.agent);
                        const label = agentName(agent.agent);
                        return (
                          <div key={agent.agent} className="flex items-center gap-1.5">
                            <AgentIcon
                              agentKey={agent.agent}
                              displayName={label}
                              className="h-4 w-4 shrink-0 rounded-md"
                            />
                            <span className={cn("text-[12px]", on ? "text-secondary" : "text-faint")}>
                              {label}
                            </span>
                            <ToggleSwitch
                              checked={on}
                              loading={pending.has(`${agent.agent}:${server.name}`)}
                              onChange={() => void toggleServer(server, agent)}
                              title={
                                on
                                  ? t("mcp.toggle.disable", { name: server.name, agent: label })
                                  : t("mcp.toggle.enable", { name: server.name, agent: label })
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
