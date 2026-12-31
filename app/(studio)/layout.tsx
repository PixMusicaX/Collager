import type { Metadata, Viewport } from "next";
import { studioFontVars } from "../fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "collager26 — 100 frames, one story",
  description: "Turn up to 100 photos and clips into a 1080×1920 reel, a single living collage or a nested zoom-out video, with story-style text.",
  applicationName: "collager26",
  appleWebApp: { title: "collager26", capable: true, statusBarStyle: "black-translucent" },
  openGraph: {
    title: "collager26",
    description: "100 frames, one story. Living collages and reels, made in your browser.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#0b0a10" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={studioFontVars}>
      <body>{children}</body>
    </html>
  );
}
