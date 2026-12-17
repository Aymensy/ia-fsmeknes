"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Module, Semester } from "@/lib/types";

interface AdminStructureTabProps {
  semesters: Semester[];
  modules: Module[];
  busy: boolean;
  semCode: string;
  onSemCodeChange: (v: string) => void;
  semLabel: string;
  onSemLabelChange: (v: string) => void;
  semOrder: number;
  onSemOrderChange: (v: number) => void;
  onCreateSemester: (e: React.FormEvent) => void;
  onToggleSemester: (sem: Semester) => void;
  onDeleteSemester: (id: string) => void;
  modSemesterId: string;
  onModSemesterIdChange: (v: string) => void;
  modCode: string;
  onModCodeChange: (v: string) => void;
  modName: string;
  onModNameChange: (v: string) => void;
  modOrder: number;
  onModOrderChange: (v: number) => void;
  onCreateModule: (e: React.FormEvent) => void;
  onDeleteModule: (id: string) => void;
}

export function AdminStructureTab({
  semesters,
  modules,
  busy,
  semCode,
  onSemCodeChange,
  semLabel,
  onSemLabelChange,
  semOrder,
  onSemOrderChange,
  onCreateSemester,
  onToggleSemester,
  onDeleteSemester,
  modSemesterId,
  onModSemesterIdChange,
  modCode,
  onModCodeChange,
  modName,
  onModNameChange,
  modOrder,
  onModOrderChange,
  onCreateModule,
  onDeleteModule,
}: AdminStructureTabProps) {
  return (
    <section className="grid gap-6 lg:grid-cols-2">
      {/* Semesters */}
      <div className="rounded-[4px] border border-grid-line bg-surface p-5">
        <h2 className="mb-4 font-mono text-xs font-bold uppercase tracking-wider text-ink">
          Semestres (`semesters`)
        </h2>
        <form onSubmit={onCreateSemester} className="mb-5 grid gap-2 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Code (S3)"
            value={semCode}
            onChange={(e) => onSemCodeChange(e.target.value)}
            className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs"
          />
          <input
            type="text"
            required
            placeholder="Libellé (Semestre 3)"
            value={semLabel}
            onChange={(e) => onSemLabelChange(e.target.value)}
            className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs sm:col-span-2"
          />
          <input
            type="number"
            min={0}
            value={semOrder}
            onChange={(e) => onSemOrderChange(Number(e.target.value))}
            className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3 py-2 font-mono text-xs font-semibold text-white sm:col-span-4"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter un semestre
          </button>
        </form>

        <div className="space-y-2">
          {semesters.map((sem) => (
            <div
              key={sem.id}
              className="flex items-center justify-between gap-2 rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs"
            >
              <div>
                <span className="font-bold text-blueprint">{sem.code}</span> —{" "}
                {sem.label}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleSemester(sem)}
                  className={`rounded-[2px] px-2 py-0.5 text-[10px] font-bold ${
                    sem.is_active
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-grid-line text-slate-body"
                  }`}
                >
                  {sem.is_active ? "Actif" : "Masqué"}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSemester(sem.id)}
                  className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                  title="Supprimer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modules */}
      <div className="rounded-[4px] border border-grid-line bg-surface p-5">
        <h2 className="mb-4 font-mono text-xs font-bold uppercase tracking-wider text-ink">
          Modules (`modules`)
        </h2>
        <form onSubmit={onCreateModule} className="mb-5 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={modSemesterId}
              onChange={(e) => onModSemesterIdChange(e.target.value)}
              className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs"
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Code (ex: BD1)"
              value={modCode}
              onChange={(e) => onModCodeChange(e.target.value)}
              className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Nom complet du module"
              value={modName}
              onChange={(e) => onModNameChange(e.target.value)}
              className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs sm:col-span-3"
            />
            <input
              type="number"
              min={0}
              value={modOrder}
              onChange={(e) => onModOrderChange(Number(e.target.value))}
              className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3 py-2 font-mono text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter le module
          </button>
        </form>

        <div className="max-h-96 space-y-2 overflow-y-auto">
          {modules.map((mod) => {
            const sem = semesters.find((s) => s.id === mod.semester_id);
            return (
              <div
                key={mod.id}
                className="flex items-center justify-between gap-2 rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs"
              >
                <div className="min-w-0 truncate">
                  <span className="font-bold text-blueprint">{sem?.code}</span> •{" "}
                  <span className="font-semibold">{mod.code}</span> — {mod.name}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteModule(mod.id)}
                  className="shrink-0 text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                  title="Supprimer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
