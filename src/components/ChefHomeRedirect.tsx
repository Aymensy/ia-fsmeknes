"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function ChefHomeRedirect() {
  const router = useRouter();
  const [showReturn, setShowReturn] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkChefSession() {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active || !session?.user) return;

        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", session.user.id)
          .maybeSingle();

        if (!active || profile?.role !== "chef") return;

        const isPublicView =
          new URLSearchParams(window.location.search).get("public") === "1";

        if (isPublicView) {
          setShowReturn(true);
        } else {
          router.replace("/chef");
        }
      } catch {
        // Ignore auth lookup failures silently on public home
      }
    }

    void checkChefSession();

    return () => {
      active = false;
    };
  }, [router]);

  if (!showReturn) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-amber-500/50 bg-amber-50/75 px-3.5 py-2 font-mono text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Building2 className="h-3.5 w-3.5 shrink-0" />
          Mode portail public
        </span>
        <Link
          href="/chef"
          className="font-bold underline decoration-amber-600/60 underline-offset-2 hover:text-amber-700 dark:hover:text-amber-100"
        >
          Retour à l&apos;Espace Chef →
        </Link>
      </div>
    </div>
  );
}
