"use client";

import React from "react";
import type { Module, ResourceCategory, Semester } from "@/lib/types";

const CATEGORIES: ResourceCategory[] = ["Cours", "TD", "Exercices", "Examens"];

interface UploadFormFieldsProps {
  honeypot: string;
  onHoneypotChange: (v: string) => void;
  semesters: Semester[];
  activeSemesters: Semester[];
  filteredModules: Module[];
  selectedSemesterId: string;
  onSemesterChange: (v: string) => void;
  selectedModuleId: string;
  onModuleChange: (v: string) => void;
  category: ResourceCategory;
  onCategoryChange: (c: ResourceCategory) => void;
  title: string;
  onTitleChange: (v: string) => void;
  uploaderName: string;
  onUploaderNameChange: (v: string) => void;
}

export function UploadFormFields({
  honeypot,
  onHoneypotChange,
  semesters,
  activeSemesters,
  filteredModules,
  selectedSemesterId,
  onSemesterChange,
  selectedModuleId,
  onModuleChange,
  category,
  onCategoryChange,
  title,
  onTitleChange,
  uploaderName,
  onUploaderNameChange,
}: UploadFormFieldsProps) {
  return (
    <>
      {/* Invisible Honeypot Trap (hidden off-screen for human users) */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="website_url">Site web</label>
        <input
          id="website_url"
          name="website_url"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => onHoneypotChange(e.target.value)}
        />
      </div>

      {/* Semester & Module */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
            Semestre
          </label>
          <select
            value={selectedSemesterId}
            onChange={(e) => onSemesterChange(e.target.value)}
            className="w-full rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-blueprint"
            required
          >
            {(activeSemesters.length > 0 ? activeSemesters : semesters).map((sem) => (
              <option key={sem.id} value={sem.id}>
                {sem.code} — {sem.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
            Module
          </label>
          <select
            value={selectedModuleId}
            onChange={(e) => onModuleChange(e.target.value)}
            className="w-full rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-blueprint"
            required
          >
            {filteredModules.length === 0 ? (
              <option value="">Aucun module pour ce semestre</option>
            ) : (
              filteredModules.map((mod) => (
                <option key={mod.id} value={mod.id}>
                  {mod.name} ({mod.code})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Category */}
      <div>
        <span className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
          Branche
        </span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onCategoryChange(cat)}
                className={`rounded-[3px] border py-2 font-mono text-xs font-semibold transition-all ${
                  active
                    ? "border-blueprint bg-blueprint text-white shadow-blueprint-sm"
                    : "border-grid-line bg-surface text-slate-body hover:border-blueprint/60 hover:text-ink"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Title & Optional Name */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
            Titre du document *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Ex: TD 2 Corrigé — Pointeurs en C"
            maxLength={140}
            required
            className="w-full rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none placeholder:text-slate-meta focus:border-blueprint"
          />
        </div>

        <div>
          <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
            Votre nom (optionnel)
          </label>
          <input
            type="text"
            value={uploaderName}
            onChange={(e) => onUploaderNameChange(e.target.value)}
            placeholder="Étudiant(e) anonyme"
            maxLength={60}
            className="w-full rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none placeholder:text-slate-meta focus:border-blueprint"
          />
        </div>
      </div>
    </>
  );
}
