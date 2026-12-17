"use client";

import React from "react";
import { CheckCheck, Heart, ThumbsUp } from "lucide-react";
import type { ReactionCounts, ReactionType } from "@/lib/types";

interface AnnouncementReactionsBarProps {
  announcementId: string;
  counts: ReactionCounts;
  userReactions: ReactionType[];
  pendingKey: string | null;
  onToggle: (announcementId: string, type: ReactionType) => void;
  /** Disabled when offline (reactions need the server). */
  disabled?: boolean;
}

const REACTION_ITEMS: Array<{
  type: ReactionType;
  label: string;
  Icon: typeof CheckCheck;
}> = [
  { type: "seen", label: "Vu", Icon: CheckCheck },
  { type: "helpful", label: "Utile", Icon: ThumbsUp },
  { type: "heart", label: "J'aime", Icon: Heart },
];

export function AnnouncementReactionsBar({
  announcementId,
  counts,
  userReactions,
  pendingKey,
  onToggle,
  disabled = false,
}: AnnouncementReactionsBarProps) {
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-2 border-t border-grid-line pt-2.5"
      aria-label="Réactions rapides"
    >
      {REACTION_ITEMS.map(({ type, label, Icon }) => {
        const active = userReactions.includes(type);
        const count = counts[type] ?? 0;
        const isPending = pendingKey === `${announcementId}:${type}`;

        return (
          <button
            key={type}
            type="button"
            disabled={isPending || disabled}
            title={disabled ? "Connexion requise" : undefined}
            aria-pressed={active}
            onClick={() => onToggle(announcementId, type)}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[3px] border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
              active
                ? "border-blueprint bg-blueprint-tint font-semibold text-blueprint"
                : "border-grid-line bg-paper text-slate-body hover:border-blueprint/60 hover:text-ink"
            } disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
            <span className="tabular-nums text-[10px] opacity-80">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
