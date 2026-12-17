"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bug,
  CheckCircle2,
  ChevronDown,
  EyeOff,
  Flag,
  Globe,
  Monitor,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  apiDeleteBug,
  apiFetchBugs,
  apiUpdateBugStatus,
} from "@/components/admin/adminApi";
import {
  formatDateTimeFr,
  formatRelativeTimeFr,
} from "@/components/admin/formatDate";
import {
  BUG_CATEGORY_META,
  formatBugPagePath,
  parseUserAgentShort,
} from "@/lib/bug-utils";
import type {
  BugReport,
  BugReportSource,
  BugReportStatus,
} from "@/lib/types";

interface AdminBugsTabProps {
  initialBugs: BugReport[];
  openCount: number;
  onOpenCountChange: (count: number) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const STATUS_PILLS: Array<{ value: BugReportStatus; label: string }> = [
  { value: "open", label: "Ouverts" },
  { value: "resolved", label: "Résolus" },
  { value: "ignored", label: "Ignorés" },
];

const SOURCE_PILLS: Array<{ value: "all" | BugReportSource; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "auto", label: "Auto" },
  { value: "manual", label: "Signalements" },
];

function getCategoryBadgeClasses(tone: "red" | "amber" | "blue" | "slate"): string {
  if (tone === "red") {
    return "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300";
  }
  if (tone === "amber") {
    return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300";
  }
  if (tone === "blue") {
    return "border-blueprint/40 bg-blueprint-tint text-blueprint";
  }
  return "border-grid-line bg-paper text-slate-body";
}

export function AdminBugsTab({
  initialBugs,
  openCount,
  onOpenCountChange,
  onNotify,
  onError,
}: AdminBugsTabProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<BugReportStatus>("open");
  const [sourceFilter, setSourceFilter] = useState<"all" | BugReportSource>("all");
  const [bugs, setBugs] = useState<BugReport[]>(initialBugs);
  const [loading, setLoading] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const fetchSeqRef = useRef(0);
  const skipInitialFetchRef = useRef(true);

  useEffect(() => {
    if (statusFilter === "open" && sourceFilter === "all") {
      setBugs(initialBugs);
    }
  }, [initialBugs, statusFilter, sourceFilter]);

  const loadBugs = useCallback(
    async (
      nextStatus: BugReportStatus,
      nextSource: "all" | BugReportSource,
      announceSuccess = false
    ) => {
      const seq = ++fetchSeqRef.current;
      setLoading(true);
      try {
        const { ok, data } = await apiFetchBugs({
          status: nextStatus,
          source: nextSource,
        });
        if (seq !== fetchSeqRef.current) return;

        if (!ok || !data.bugs) {
          onError(data.error ?? "Impossible de charger les signalements.");
          return;
        }

        setBugs(data.bugs);
        if (typeof data.openCount === "number") {
          onOpenCountChange(data.openCount);
        }
        if (announceSuccess) {
          onNotify("Liste des bugs et signalements actualisée.");
        }
      } catch {
        if (seq === fetchSeqRef.current) {
          onError("Erreur réseau lors du chargement des signalements.");
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [onError, onNotify, onOpenCountChange]
  );

  useEffect(() => {
    if (
      skipInitialFetchRef.current &&
      statusFilter === "open" &&
      sourceFilter === "all"
    ) {
      skipInitialFetchRef.current = false;
      return;
    }
    skipInitialFetchRef.current = false;
    void loadBugs(statusFilter, sourceFilter);
  }, [statusFilter, sourceFilter, loadBugs]);

  async function handleStatusUpdate(report: BugReport, nextStatus: BugReportStatus) {
    if (mutatingId) return;
    setMutatingId(report.id);
    try {
      const { ok, data } = await apiUpdateBugStatus(report.id, nextStatus);
      if (!ok || !data.bug) {
        onError(data.error ?? "Impossible de mettre à jour le statut.");
        return;
      }

      if (report.status === "open" && nextStatus !== "open") {
        onOpenCountChange(Math.max(0, openCount - 1));
      } else if (report.status !== "open" && nextStatus === "open") {
        onOpenCountChange(openCount + 1);
      }

      if (statusFilter === nextStatus) {
        setBugs((prev) =>
          prev.map((item) => (item.id === report.id ? data.bug! : item))
        );
      } else {
        setBugs((prev) => prev.filter((item) => item.id !== report.id));
      }

      const label =
        nextStatus === "resolved"
          ? "Signalement marqué comme résolu."
          : nextStatus === "ignored"
            ? "Signalement ignoré."
            : "Signalement rouvert.";
      onNotify(label);
      router.refresh();
    } catch {
      onError("Erreur réseau lors de la mise à jour du signalement.");
    } finally {
      setMutatingId(null);
    }
  }

  async function handleDelete(report: BugReport) {
    if (mutatingId) return;
    if (!confirm("Supprimer définitivement ce signalement ?")) return;

    setMutatingId(report.id);
    try {
      const { ok, data } = await apiDeleteBug(report.id);
      if (!ok) {
        onError(data.error ?? "Impossible de supprimer le signalement.");
        return;
      }

      if (report.status === "open") {
        onOpenCountChange(Math.max(0, openCount - 1));
      }
      setBugs((prev) => prev.filter((item) => item.id !== report.id));
      onNotify("Signalement supprimé.");
      router.refresh();
    } catch {
      onError("Erreur réseau lors de la suppression.");
    } finally {
      setMutatingId(null);
    }
  }

  return (
    <section className="rounded-[4px] border border-grid-line bg-surface p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
            Bugs &amp; Signalements (`bug_reports`)
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-slate-meta">
            Erreurs automatiques dédupliquées et retours des étudiants
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBugs(statusFilter, sourceFilter, true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs font-medium text-blueprint hover:border-blueprint disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {/* Filter Pills */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-grid-line pb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_PILLS.map((pill) => {
            const active = statusFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setStatusFilter(pill.value)}
                className={`inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  active
                    ? "border-blueprint bg-blueprint text-white shadow-blueprint-sm"
                    : "border-grid-line bg-paper text-slate-body hover:border-blueprint/60 hover:text-ink"
                }`}
              >
                <span>{pill.label}</span>
                {pill.value === "open" && (
                  <span
                    className={`rounded-[2px] px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : openCount > 0
                          ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                          : "bg-grid-line text-slate-meta"
                    }`}
                  >
                    {openCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SOURCE_PILLS.map((pill) => {
            const active = sourceFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setSourceFilter(pill.value)}
                className={`rounded-[3px] border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? "border-blueprint bg-blueprint-tint text-blueprint"
                    : "border-grid-line bg-paper text-slate-meta hover:border-blueprint/60 hover:text-ink"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading && bugs.length === 0 ? (
        <p className="py-10 text-center font-mono text-xs text-slate-meta">
          Chargement des signalements...
        </p>
      ) : bugs.length === 0 ? (
        <p className="py-10 text-center font-mono text-xs text-slate-meta">
          Aucun bug ou signalement dans cette vue.
        </p>
      ) : (
        <div className="space-y-3">
          {bugs.map((report) => {
            const categoryMeta = BUG_CATEGORY_META[report.category];
            const isAuto = report.source === "auto";
            const isMutating = mutatingId === report.id;
            const hasContext =
              report.context !== null && Object.keys(report.context).length > 0;
            const hasDetails = Boolean(report.stack_trace) || hasContext;

            return (
              <article
                key={report.id}
                className="rounded-[3px] border border-grid-line bg-paper/70 p-4 transition-colors hover:border-blueprint/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider">
                    <span
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 ${
                        isAuto
                          ? "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300"
                          : "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      }`}
                    >
                      {isAuto ? (
                        <Bug className="h-3 w-3" />
                      ) : (
                        <Flag className="h-3 w-3" />
                      )}
                      {isAuto ? "Auto" : "Manuel"}
                    </span>

                    <span
                      className={`rounded-[2px] border px-2 py-0.5 ${getCategoryBadgeClasses(
                        categoryMeta?.tone ?? "slate"
                      )}`}
                    >
                      {categoryMeta?.label ?? report.category}
                    </span>

                    {report.occurrence_count > 1 && (
                      <span
                        title="Nombre total d'occurrences détectées"
                        className="rounded-[2px] border border-red-400 bg-red-600 px-1.5 py-0.5 text-white"
                      >
                        ×{report.occurrence_count}
                      </span>
                    )}
                  </div>

                  <time
                    dateTime={report.last_seen_at}
                    suppressHydrationWarning
                    className="font-mono text-[11px] text-slate-meta"
                    title={`Dernière vue : ${formatDateTimeFr(report.last_seen_at)}`}
                  >
                    {formatRelativeTimeFr(report.last_seen_at)} •{" "}
                    {formatDateTimeFr(report.last_seen_at)}
                  </time>
                </div>

                <p className="mt-2.5 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ink">
                  {report.message}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] text-slate-meta">
                  <span
                    className="inline-flex max-w-full items-center gap-1 truncate"
                    title={report.page_url}
                  >
                    <Globe className="h-3 w-3 shrink-0 text-blueprint" />
                    <span className="truncate">
                      {formatBugPagePath(report.page_url)}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1">
                    <Monitor className="h-3 w-3 shrink-0 text-blueprint" />
                    <span>
                      {parseUserAgentShort(report.user_agent)}
                      {report.viewport ? ` (${report.viewport})` : ""}
                    </span>
                  </span>

                  {report.resolved_at && (
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Traité par {report.resolved_by ?? "Staff"} •{" "}
                      {formatDateTimeFr(report.resolved_at)}
                    </span>
                  )}
                </div>

                {hasDetails && (
                  <details className="group mt-3 rounded-[3px] border border-grid-line bg-surface px-3 py-2">
                    <summary className="flex cursor-pointer list-none items-center justify-between font-mono text-[11px] font-semibold text-blueprint">
                      <span>Détails techniques (Stack trace / Contexte)</span>
                      <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-2 space-y-2 border-t border-grid-line pt-2">
                      {report.stack_trace && (
                        <div>
                          <span className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-meta">
                            Stack trace
                          </span>
                          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[2px] bg-paper p-2.5 font-mono text-[11px] text-ink">
                            {report.stack_trace}
                          </pre>
                        </div>
                      )}
                      {hasContext && (
                        <div>
                          <span className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-meta">
                            Contexte
                          </span>
                          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-[2px] bg-paper p-2.5 font-mono text-[11px] text-ink">
                            {JSON.stringify(report.context, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  </details>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-grid-line/70 pt-3">
                  {report.status !== "resolved" && (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => void handleStatusUpdate(report, "resolved")}
                      className="inline-flex items-center gap-1 rounded-[3px] border border-emerald-400 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Résoudre
                    </button>
                  )}

                  {report.status !== "ignored" && (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => void handleStatusUpdate(report, "ignored")}
                      className="inline-flex items-center gap-1 rounded-[3px] border border-grid-line bg-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-body transition-colors hover:border-ink hover:text-ink disabled:opacity-50"
                    >
                      <EyeOff className="h-3 w-3" />
                      Ignorer
                    </button>
                  )}

                  {report.status !== "open" && (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => void handleStatusUpdate(report, "open")}
                      className="inline-flex items-center gap-1 rounded-[3px] border border-blueprint/50 bg-blueprint-tint px-2.5 py-1 font-mono text-[11px] font-semibold text-blueprint transition-colors hover:bg-blueprint hover:text-white disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Rouvrir
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleDelete(report)}
                    className="inline-flex items-center gap-1 rounded-[3px] border border-red-300 bg-red-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Supprimer
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
