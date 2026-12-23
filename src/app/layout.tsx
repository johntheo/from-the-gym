import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Reenie_Beanie, Special_Elite } from "next/font/google";
import { TZ_SCRIPT } from "@/lib/zone";
import "./globals.css";

// Caderno do armário: Reenie Beanie (handwriting) and Special Elite (typewriter captions).
const hand = Reenie_Beanie({ weight: "400", subsets: ["latin"], variable: "--font-hand" });
const type = Special_Elite({ weight: "400", subsets: ["latin"], variable: "--font-type" });

export const metadata: Metadata = {
  title: "From the Gym",
  description: "Your gym keeps a diary about you.",
  metadataBase: new URL("https://fromthegym.app"),
  icons: { icon: [{ url: "/favicon.ico", sizes: "16x16 32x32 48x48" }, { url: "/favicon.svg", type: "image/svg+xml" }], apple: "/apple-touch-icon.png" },
  // og:url is the home on every page: the other pages are private (entries) or not worth a preview of their own.
  openGraph: { type: "website", url: "/", siteName: "From the Gym", images: [{ url: "/og.png", width: 1200, height: 630, alt: "From the Gym: Your gym keeps a diary about you." }] },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

// The browser bar matches the AppBar (--locker-deep); same value as manifest.theme_color.
// cover: the green reaches under the notch; the AppBar and the sheets pad themselves with env(safe-area-inset-*).
export const viewport: Viewport = { themeColor: "#243C30", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${hand.variable} ${type.variable}`}>
      <body>
        {/* The browser's time zone, so dates match the lifter's day without push (src/lib/zone). */}
        <script dangerouslySetInnerHTML={{ __html: TZ_SCRIPT }} />
        {children}
        {/* Vercel Web Analytics: sem cookies, sem ID persistente. Fora da Vercel não envia nada. */}
        <Analytics />
      </body>
    </html>
  );
}
