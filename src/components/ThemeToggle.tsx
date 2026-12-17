"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyTheme, type ThemeMode } from "@/lib/theme";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setTheme(
      document.documentElement.classList.contains("dark") ? "dark" : "light"
    );
  }, []);

  function handleToggle() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
  }

  const isDark = mounted && theme === "dark";
  const label = isDark ? "Passer en thème clair" : "Passer en thème sombre";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center rounded-[3px] border border-grid-line bg-surface font-mono text-xs text-slate-meta transition-colors hover:border-blueprint hover:text-blueprint ${
        compact ? "min-h-[36px] min-w-[36px] p-1.5" : "min-h-[40px] min-w-[40px] p-2"
      }`}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
