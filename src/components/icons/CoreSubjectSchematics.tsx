"use client";

import React from "react";

export function PythonAlgoSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Blueprint alignment guides */}
      <line x1="12" y1="40" x2="116" y2="40" stroke="var(--blueprint-fill)" strokeWidth="0.75" strokeDasharray="2 2" />
      <line x1="64" y1="8" x2="64" y2="72" stroke="var(--blueprint-fill)" strokeWidth="0.75" strokeDasharray="2 2" />

      {/* Algorithmic flowchart nodes on left & right */}
      <path d="M18 22 H38 M18 22 V56 H38" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="2.5 2" />
      <circle cx="18" cy="22" r="4" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <circle cx="18" cy="56" r="4" fill="var(--blueprint-fill)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />

      <path d="M90 24 H110 V58 H90" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="2.5 2" />
      <rect x="105.5" y="19.5" width="9" height="9" rx="1.5" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <circle cx="110" cy="58" r="4" fill="var(--blueprint-cobalt)" />

      {/* Interlocking Python Blueprint Twin-Coil Emblem */}
      <path
        d="M63 14 C50 14 48 19 48 25 V31 H64 V34 H43 C37 34 33 38 33 46 C33 54 37 58 43 58 H49 V50 C49 44 53 40 60 40 H73 C77 40 80 37 80 32 V22 C80 17 75 14 63 14 Z"
        fill="var(--blueprint-tint)"
        stroke="var(--blueprint-cobalt)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M65 66 C78 66 80 61 80 55 V49 H64 V46 H85 C91 46 95 42 95 34 C95 26 91 22 85 22 H79 V30 C79 36 75 40 68 40 H55 C51 40 48 43 48 48 V58 C48 63 53 66 65 66 Z"
        fill="var(--blueprint-fill)"
        fillOpacity="0.82"
        stroke="var(--blueprint-cobalt)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Crisp coil eyes */}
      <circle cx="55" cy="22" r="2.3" fill="var(--blueprint-cobalt)" />
      <circle cx="73" cy="58" r="2.3" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
    </svg>
  );
}

export function CProgSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Technical C braces framing */}
      <path d="M18 16 C12 16 12 22 12 28 V35 C12 38 9 40 7 40 C9 40 12 42 12 45 V52 C12 58 12 64 18 64" stroke="var(--blueprint-cobalt)" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M72 16 C78 16 78 22 78 28 V35 C78 38 81 40 83 40 C81 40 78 42 78 45 V52 C78 58 78 64 72 64" stroke="var(--blueprint-cobalt)" strokeWidth="1.35" strokeLinecap="round" />

      {/* Offset cobalt-periwinkle depth shadow for C emblem */}
      <path
        d="M59 27 A18 18 0 1 0 59 57 L52 51 A10 10 0 1 1 52 33 Z"
        transform="translate(3 3)"
        fill="var(--blueprint-fill)"
        fillOpacity="0.7"
      />
      {/* Precision-drafted C Emblem */}
      <path
        d="M58 25 A18 18 0 1 0 58 55 L51 49 A10 10 0 1 1 51 31 Z"
        fill="var(--bg-surface)"
        stroke="var(--blueprint-cobalt)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Memory pointer callout (*p -> 0x01 / 0x02) */}
      <line x1="83" y1="40" x2="94" y2="40" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <path d="M90 36.5 L95 40 L90 43.5" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
      <text x="80" y="29" fill="var(--blueprint-cobalt)" fontSize="8" fontFamily="monospace" fontWeight="700">
        *p
      </text>
      <rect x="96" y="18" width="24" height="44" rx="2" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <line x1="96" y1="33" x2="120" y2="33" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <line x1="96" y1="47" x2="120" y2="47" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <rect x="100" y="22" width="16" height="7" fill="var(--blueprint-fill)" fillOpacity="0.75" />
      <text x="99" y="43" fill="var(--blueprint-cobalt)" fontSize="6.5" fontFamily="monospace" fontWeight="700">
        0x01
      </text>
      <text x="99" y="57" fill="var(--blueprint-cobalt)" fontSize="6.5" fontFamily="monospace" fontWeight="700">
        0x02
      </text>
    </svg>
  );
}

export function AlgebreSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Matrix Brackets & 3x3 cells */}
      <path d="M18 16 H12 V64 H18" stroke="var(--blueprint-cobalt)" strokeWidth="1.5" strokeLinecap="square" />
      <path d="M56 16 H62 V64 H56" stroke="var(--blueprint-cobalt)" strokeWidth="1.5" strokeLinecap="square" />
      {/* Diagonal highlighted cells */}
      <rect x="20" y="21" width="10" height="10" rx="1" fill="var(--blueprint-cobalt)" />
      <rect x="32" y="21" width="10" height="10" rx="1" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="44" y="21" width="10" height="10" rx="1" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="20" y="35" width="10" height="10" rx="1" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="32" y="35" width="10" height="10" rx="1" fill="var(--blueprint-fill)" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <rect x="44" y="35" width="10" height="10" rx="1" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="20" y="49" width="10" height="10" rx="1" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="32" y="49" width="10" height="10" rx="1" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="44" y="49" width="10" height="10" rx="1" fill="var(--blueprint-cobalt)" />

      {/* Coordinate Vector Space (x, y, z + resultant vector) */}
      <line x1="74" y1="62" x2="74" y2="14" stroke="var(--blueprint-cobalt)" strokeWidth="1.15" />
      <path d="M71.5 18 L74 13 L76.5 18" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" fill="none" />
      <line x1="74" y1="62" x2="118" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="1.15" />
      <path d="M114 59.5 L119 62 L114 64.5" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" fill="none" />
      <line x1="74" y1="62" x2="94" y2="48" stroke="var(--blueprint-fill)" strokeWidth="1" strokeDasharray="2 2" />

      {/* Orthogonal projection & cobalt vector */}
      <polygon points="74,62 108,24 108,62" fill="var(--blueprint-fill)" fillOpacity="0.28" />
      <line x1="108" y1="24" x2="108" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" strokeDasharray="2 2" />
      <line x1="74" y1="24" x2="108" y2="24" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" strokeDasharray="2 2" />
      <line x1="74" y1="62" x2="107" y2="25" stroke="var(--blueprint-cobalt)" strokeWidth="1.75" />
      <path d="M101.5 26 L108 24 L106.5 30.5" fill="var(--blueprint-cobalt)" />
      <text x="109" y="21" fill="var(--blueprint-cobalt)" fontSize="8" fontFamily="monospace" fontWeight="700">
        v⃗
      </text>
    </svg>
  );
}
