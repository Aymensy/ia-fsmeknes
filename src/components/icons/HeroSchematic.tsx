"use client";

import React from "react";

/**
 * Isometric blueprint schematics directly inspired by the attached Making Software manual.
 */
export function HeroBlueprintSchematic({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 270"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Vertical dashed exploded alignment axes */}
      <line x1="90" y1="68" x2="90" y2="205" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="4 4" opacity="0.55" />
      <line x1="270" y1="68" x2="270" y2="205" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="4 4" opacity="0.55" />
      <line x1="180" y1="35" x2="180" y2="232" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="3 4" opacity="0.45" />

      {/* Bottom Layer: Archive Shell */}
      <path d="M180 156 L282 195 L180 234 L78 195 Z" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <path d="M78 195 L78 205 L180 244 L282 205 L282 195" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <ellipse cx="180" cy="195" rx="34" ry="14" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="3 2" />

      {/* Middle Layer: Magnetic Knowledge Disk */}
      <ellipse cx="180" cy="134" rx="68" ry="27" fill="var(--blueprint-fill)" fillOpacity="0.88" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <ellipse cx="180" cy="134" rx="20" ry="8" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <ellipse cx="180" cy="134" rx="8" ry="3.2" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1" />

      {/* Top Layer: Exploded Blueprint Folio */}
      <path d="M180 34 L274 70 L180 106 L86 70 Z" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.3" />
      <path d="M86 70 L86 79 L180 115 L274 79 L274 70" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      {/* Top cut-out shutter detail */}
      <path d="M150 56 L208 78 L184 88 L126 66 Z" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />

      {/* Callout arrows & crisp technical labels */}
      <line x1="255" y1="54" x2="292" y2="54" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <text x="296" y="57" fill="var(--blueprint-cobalt)" fontSize="8.5" fontFamily="monospace">
        COURS.PDF
      </text>

      <line x1="60" y1="134" x2="112" y2="134" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <text x="10" y="137" fill="var(--blueprint-cobalt)" fontSize="8.5" fontFamily="monospace">
        TD_SERIE
      </text>

      <line x1="248" y1="210" x2="292" y2="210" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <text x="296" y="213" fill="var(--blueprint-cobalt)" fontSize="8.5" fontFamily="monospace">
        EXAMENS
      </text>
    </svg>
  );
}
