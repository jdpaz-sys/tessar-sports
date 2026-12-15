import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  JetBrains_Mono,
  Manrope,
} from "next/font/google";
import { SITE_CONFIG } from "@/shared/site-config";
import { indexableSiteOrigin } from "@/shared/site-seo";
import "./globals.css";

const bricolageDisplay = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const manropeSans = Manrope({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: indexableSiteOrigin,
  robots: { index: false, follow: false },
  title: {
    default: `${SITE_CONFIG.name} — Reserva canchas deportivas`,
    template: `%s · ${SITE_CONFIG.name}`,
  },
  description: SITE_CONFIG.description,
  applicationName: SITE_CONFIG.name,
  manifest: "/manifest.json",
  icons: {
    icon: [
      {
        url: "/favicon.ico",
        sizes: "48x48",
      },
      {
        url: "/favicon-32x32.png",
        type: "image/png",
        sizes: "32x32",
      },
      {
        url: "/icon.png",
        type: "image/png",
        sizes: "192x192",
      },
      {
        url: "/icon-512.png",
        type: "image/png",
        sizes: "512x512",
      },
    ],
    shortcut: ["/favicon-32x32.png"],
    apple: { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
  },
  openGraph: {
    title: `${SITE_CONFIG.name} — Separa tu cancha sin esperar por WhatsApp`,
    description: SITE_CONFIG.description,
    siteName: SITE_CONFIG.name,
    locale: "es_PE",
    type: "website",
    images: indexableSiteOrigin ? [
      {
        url: SITE_CONFIG.media.heroDesktopPoster,
        width: 1920,
        height: 1080,
        alt: SITE_CONFIG.name,
      },
    ] : undefined,
  },
  twitter: {
    card: indexableSiteOrigin ? "summary_large_image" : "summary",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B2239",
};

const fontVariables = `${bricolageDisplay.variable} ${manropeSans.variable} ${jetbrainsMono.variable}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-PE" className={fontVariables}>
      <body className={fontVariables}>{children}</body>
    </html>
  );
}
