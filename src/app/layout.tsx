import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Newsreader, Pixelify_Sans } from "next/font/google";
import { BugTracker } from "@/components/BugTracker";
import { DisablePinchZoom } from "@/components/DisablePinchZoom";
import { Footer } from "@/components/Footer";
import { PullToRefresh } from "@/components/PullToRefresh";
import { PwaManager } from "@/components/PwaManager";
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  THEME_INIT_SCRIPT,
} from "@/lib/theme";
import "./globals.css";

const pixelFont = Pixelify_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-pixel",
  display: "swap",
});

const serifFont = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  // iOS Safari auto-links phone numbers / dates by rewriting text nodes,
  // which breaks React hydration (#418)
  formatDetection: { telephone: false, date: false, email: false, address: false },
  title: "Informatique Appliquée • FS Meknès — Espace d'entraide",
  description:
    "Plateforme collaborative de partage de cours, séries de TD, exercices et examens pour la filière Informatique Appliquée à la Faculté des Sciences de Meknès (UMI).",
  applicationName: "IA FS Meknès",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "IA FS Meknès",
  },
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", sizes: "48x48", type: "image/x-icon" },
      { url: "/icons/icon.svg?v=2", sizes: "any", type: "image/svg+xml" },
      { url: "/icons/icon-192x192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico?v=2", type: "image/x-icon" }],
    apple: [
      { url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: LIGHT_THEME_COLOR },
    { media: "(prefers-color-scheme: dark)", color: DARK_THEME_COLOR },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${pixelFont.variable} ${serifFont.variable} ${monoFont.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="flex min-h-screen flex-col bg-paper text-ink antialiased"
      >
        <PullToRefresh />
        <div className="flex flex-1 flex-col">{children}</div>
        <Footer />
        <BugTracker />
        <PwaManager />
        <DisablePinchZoom />
      </body>
    </html>
  );
}
