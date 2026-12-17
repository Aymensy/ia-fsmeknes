"use client";

import React from "react";
import { Clock } from "lucide-react";
import { formatExpiryFr, isAnnouncementExpired } from "@/lib/announcements";

interface AnnouncementExpiryBadgeProps {
  expiresAt: string | null;
  nowMs?: number;
}

export function AnnouncementExpiryBadge({
  expiresAt,
  nowMs,
}: AnnouncementExpiryBadgeProps) {
  if (!expiresAt) return null;

  const expired = isAnnouncementExpired({ expires_at: expiresAt }, nowMs);
  const formatted = formatExpiryFr(expiresAt);

  if (expired) {
    return (
      <span
        suppressHydrationWarning
        className="inline-flex items-center gap-1 rounded-[2px] border border-red-400 bg-red-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
      >
        <Clock className="h-3 w-3" />
        EXPIRÉE ({formatted})
      </span>
    );
  }

  return (
    <span
      suppressHydrationWarning
      className="inline-flex items-center gap-1 rounded-[2px] border border-blueprint/30 bg-blueprint-tint px-2 py-0.5 font-mono text-[10px] font-medium text-blueprint"
    >
      <Clock className="h-3 w-3" />
      Expire le {formatted}
    </span>
  );
}
