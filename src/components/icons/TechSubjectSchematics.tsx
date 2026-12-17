"use client";

import React from "react";

export function AnalyseSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Coordinate grid & axes */}
      <line x1="14" y1="62" x2="116" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="1.15" />
      <line x1="24" y1="10" x2="24" y2="70" stroke="var(--blueprint-cobalt)" strokeWidth="1.15" />
      <path d="M21.5 14 L24 9 L26.5 14" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <path d="M112 59.5 L117 62 L112 64.5" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      {/* Riemann integral shaded region under curve */}
      <path d="M36 62 L36 32 C46 18, 60 18, 72 34 C82 47, 94 42, 102 22 L102 62 Z" fill="var(--blueprint-fill)" fillOpacity="0.45" />
      <line x1="48" y1="22" x2="48" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="0.75" strokeDasharray="2 2" />
      <line x1="60" y1="22" x2="60" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="0.75" strokeDasharray="2 2" />
      <line x1="72" y1="34" x2="72" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="0.75" strokeDasharray="2 2" />
      <line x1="86" y1="42" x2="86" y2="62" stroke="var(--blueprint-cobalt)" strokeWidth="0.75" strokeDasharray="2 2" />
      {/* Smooth analytic curve f(x) */}
      <path d="M16 52 C26 48, 30 40, 36 32 C46 18, 60 18, 72 34 C82 47, 94 42, 106 16" stroke="var(--blueprint-cobalt)" strokeWidth="1.75" strokeLinecap="round" />
      {/* Tangent & inflection point */}
      <line x1="40" y1="14" x2="68" y2="28" stroke="var(--blueprint-cobalt)" strokeWidth="1" strokeDasharray="3 2" />
      <circle cx="54" cy="21" r="2.7" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.35" />
      {/* Integral & limit labels */}
      <text x="92" y="17" fill="var(--blueprint-cobalt)" fontSize="9.5" fontFamily="serif" fontWeight="700">∫f(x)</text>
      <text x="30" y="72" fill="var(--blueprint-cobalt)" fontSize="7" fontFamily="monospace">lim x→∞</text>
    </svg>
  );
}

export function ArchitectureSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Parallel data/address bus traces */}
      <path d="M12 24 H34 M12 34 H34 M12 46 H34 M12 56 H34" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <path d="M94 24 H116 M94 34 H116 M94 46 H116 M94 56 H116" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <path d="M46 8 V18 M58 8 V18 M70 8 V18 M82 8 V18" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <path d="M46 62 V72 M58 62 V72 M70 62 V72 M82 62 V72" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      {/* Bus terminal nodes */}
      <circle cx="12" cy="24" r="2" fill="var(--blueprint-cobalt)" />
      <circle cx="12" cy="46" r="2" fill="var(--blueprint-fill)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <circle cx="116" cy="34" r="2" fill="var(--blueprint-cobalt)" />
      <circle cx="116" cy="56" r="2" fill="var(--blueprint-fill)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      {/* Isometric CPU substrate + IC package */}
      <rect x="34" y="18" width="60" height="44" rx="3" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.35" />
      <rect x="42" y="24" width="44" height="32" rx="2" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      {/* ALU / REG / CU internal registers */}
      <rect x="46" y="28" width="16" height="11" fill="var(--blueprint-fill)" fillOpacity="0.82" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="66" y="28" width="16" height="11" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <rect x="46" y="42" width="36" height="10" fill="var(--blueprint-cobalt)" fillOpacity="0.14" stroke="var(--blueprint-cobalt)" strokeWidth="0.9" />
      <text x="50" y="50" fill="var(--blueprint-cobalt)" fontSize="6.5" fontFamily="monospace" fontWeight="700">CPU • BUS</text>
    </svg>
  );
}

export function ElectroniqueSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Logic Gate 1: AND gate */}
      <line x1="12" y1="20" x2="26" y2="20" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <line x1="12" y1="34" x2="26" y2="34" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <circle cx="12" cy="20" r="2" fill="var(--blueprint-cobalt)" />
      <circle cx="12" cy="34" r="2" fill="var(--blueprint-cobalt)" />
      <path d="M26 14 H38 A13 13 0 0 1 38 40 H26 Z" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.35" />
      {/* Interconnect trace to XOR gate */}
      <path d="M51 27 H68" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <path d="M58 41 H68" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <circle cx="58" cy="41" r="2" fill="var(--blueprint-fill)" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      {/* Logic Gate 2: XOR gate */}
      <path d="M64 21 C69 29, 69 39, 64 47" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M69 21 C74 29, 74 39, 69 47 H82 C92 47, 99 40, 102 34 C99 28, 92 21, 82 21 Z" fill="var(--blueprint-fill)" fillOpacity="0.72" stroke="var(--blueprint-cobalt)" strokeWidth="1.35" strokeLinejoin="round" />
      <line x1="102" y1="34" x2="116" y2="34" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <circle cx="116" cy="34" r="2.2" fill="var(--blueprint-cobalt)" />
      {/* Binary digital square pulse waveform (1 0 1 1 0) */}
      <path d="M12 68 H24 V55 H42 V68 H58 V55 H84 V68 H102 V55 H116" stroke="var(--blueprint-cobalt)" strokeWidth="1.5" strokeLinejoin="miter" />
      <text x="29" y="65" fill="var(--blueprint-cobalt)" fontSize="6.5" fontFamily="monospace" fontWeight="700">1 0 1 1 0</text>
    </svg>
  );
}

export function MtuSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      {/* Structured academic workflow diagram */}
      <line x1="36" y1="24" x2="54" y2="24" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <path d="M50 21.5 L54.5 24 L50 26.5" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <line x1="74" y1="24" x2="92" y2="24" stroke="var(--blueprint-cobalt)" strokeWidth="1.2" />
      <path d="M88 21.5 L92.5 24 L88 26.5" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      {/* Step 01 -> 02 -> 03 nodes */}
      <rect x="14" y="14" width="22" height="20" rx="2" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <text x="19" y="27" fill="var(--blueprint-cobalt)" fontSize="8" fontFamily="monospace" fontWeight="700">01</text>
      <rect x="54" y="14" width="22" height="20" rx="2" fill="var(--blueprint-fill)" fillOpacity="0.82" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <text x="59" y="27" fill="var(--blueprint-cobalt)" fontSize="8" fontFamily="monospace" fontWeight="700">02</text>
      <rect x="92" y="14" width="22" height="20" rx="2" fill="var(--blueprint-cobalt)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <path d="M98 24 L102 28 L109 20" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      {/* Technical outline / academic folio below */}
      <path d="M64 34 V43" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" strokeDasharray="2 2" />
      <rect x="20" y="43" width="88" height="26" rx="2" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <line x1="64" y1="43" x2="64" y2="69" stroke="var(--blueprint-cobalt)" strokeWidth="1" />
      <line x1="27" y1="51" x2="57" y2="51" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <line x1="27" y1="57" x2="53" y2="57" stroke="var(--blueprint-fill)" strokeWidth="1.2" />
      <line x1="27" y1="63" x2="49" y2="63" stroke="var(--blueprint-fill)" strokeWidth="1.2" />
      <line x1="71" y1="51" x2="101" y2="51" stroke="var(--blueprint-cobalt)" strokeWidth="1.1" />
      <line x1="71" y1="57" x2="97" y2="57" stroke="var(--blueprint-fill)" strokeWidth="1.2" />
      <rect x="71" y="61" width="18" height="4" rx="1" fill="var(--blueprint-cobalt)" />
    </svg>
  );
}

export function FallbackPrismSchematic() {
  return (
    <svg viewBox="0 0 128 80" fill="none" className="h-16 w-24 sm:h-[72px] sm:w-28" aria-hidden="true">
      <path d="M64 14 L104 31 L64 48 L24 31 Z" fill="var(--blueprint-tint)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <path d="M24 31 L64 48 L64 68 L24 51 Z" fill="var(--bg-surface)" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
      <path d="M104 31 L64 48 L64 68 L104 51 Z" fill="var(--blueprint-fill)" fillOpacity="0.78" stroke="var(--blueprint-cobalt)" strokeWidth="1.25" />
    </svg>
  );
}
