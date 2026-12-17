import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "rgb(var(--bg-paper-rgb) / <alpha-value>)",
        surface: "rgb(var(--bg-surface-rgb) / <alpha-value>)",
        blueprint: {
          DEFAULT: "rgb(var(--blueprint-cobalt-rgb) / <alpha-value>)",
          hover: "rgb(var(--blueprint-hover-rgb) / <alpha-value>)",
          tint: "rgb(var(--blueprint-tint-rgb) / <alpha-value>)",
          fill: "rgb(var(--blueprint-fill-rgb) / <alpha-value>)",
          soft: "rgb(var(--blueprint-soft-rgb) / <alpha-value>)",
        },
        ink: "rgb(var(--ink-primary-rgb) / <alpha-value>)",
        "slate-meta": "rgb(var(--ink-meta-rgb) / <alpha-value>)",
        "slate-body": "rgb(var(--ink-secondary-rgb) / <alpha-value>)",
        "grid-line": "rgb(var(--grid-line-rgb) / <alpha-value>)",
      },
      fontFamily: {
        pixel: ["var(--font-pixel)", "monospace"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        blueprint: "3px 3px 0px var(--blueprint-cobalt)",
        "blueprint-sm": "2px 2px 0px var(--blueprint-cobalt)",
        "glass-blueprint": "0 24px 64px -16px var(--glass-shadow)",
        card: "0 1px 2px var(--card-shadow)",
      },
      borderRadius: {
        blueprint: "3px",
      },
    },
  },
  plugins: [],
};

export default config;
