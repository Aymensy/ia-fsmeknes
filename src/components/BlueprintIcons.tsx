"use client";

import React from "react";
import {
  AlgebreSchematic,
  CProgSchematic,
  PythonAlgoSchematic,
} from "@/components/icons/CoreSubjectSchematics";
import {
  AnalyseSchematic,
  ArchitectureSchematic,
  ElectroniqueSchematic,
  FallbackPrismSchematic,
  MtuSchematic,
} from "@/components/icons/TechSubjectSchematics";

export { BrandLogo } from "@/components/BrandLogo";
export { HeroBlueprintSchematic } from "@/components/icons/HeroSchematic";

/**
 * Tailored precision Blueprint schematic icon per module code & subject name.
 */
export function ModuleSchematic({ code, name }: { code: string; name?: string }) {
  const codeNorm = code.trim().toUpperCase();
  const nameNorm = (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // 1. Algorithmique et Python 1 (MUST precede ALG* check because "ALGO1".startsWith("ALG"))
  if (
    codeNorm.startsWith("ALGO") ||
    codeNorm.startsWith("PY") ||
    nameNorm.includes("python") ||
    nameNorm.includes("algorithmi")
  ) {
    return <PythonAlgoSchematic />;
  }

  // 2. Programmation C
  if (
    codeNorm.startsWith("PROGC") ||
    codeNorm.startsWith("LANGC") ||
    codeNorm === "C" ||
    codeNorm === "C1" ||
    nameNorm.includes("programmation c") ||
    nameNorm.includes("langage c")
  ) {
    return <CProgSchematic />;
  }

  // 3. Algèbre 1
  if (codeNorm.startsWith("ALG") || nameNorm.includes("algebre")) {
    return <AlgebreSchematic />;
  }

  // 4. Analyse 1
  if (codeNorm.startsWith("ANA") || nameNorm.includes("analyse")) {
    return <AnalyseSchematic />;
  }

  // 5. Architecture des Ordinateurs
  if (codeNorm.startsWith("ARCH") || nameNorm.includes("architecture")) {
    return <ArchitectureSchematic />;
  }

  // 6. Électronique numérique
  if (
    codeNorm.startsWith("ELEC") ||
    codeNorm.startsWith("ELN") ||
    nameNorm.includes("electronique")
  ) {
    return <ElectroniqueSchematic />;
  }

  // 7. MTU (Méthodologie du Travail Universitaire)
  if (
    codeNorm.includes("MTU") ||
    nameNorm.includes("mtu") ||
    nameNorm.includes("methodologie")
  ) {
    return <MtuSchematic />;
  }

  // Generic isometric module blueprint prism (for S2, S3, etc.)
  return <FallbackPrismSchematic />;
}
