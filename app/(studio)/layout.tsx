import type { Metadata, Viewport } from "next";
import { Anton, Inter, Pacifico, Playfair_Display, Space_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-sans" });
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500", "600"], style: ["normal", "italic"], variable: "--font-serif" });
const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-mono" });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });
const pacifico = Pacifico({ subsets: ["latin"], weight: "400", variable: "--font-script" });

export const metadata: Metadata = {
  title: "collager25 — 25 frames, one story",
  description: "Turn up to 25 photos and clips into a 1080×1920 reel or a single living collage, with story-style text.",
  applicationName: "collager25",
  appleWebApp: { title: "collager25", capable: true, statusBarStyle: "black-translucent" },
  openGraph: {
    title: "collager25",
    description: "25 frames, one story. Living collages and reels, made in your browser.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#0b0a10" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={[inter, playfair, mono, anton, pacifico].map((f) => f.variable).join(" ")}>
      <body>{children}</body>
    </html>
  );
}
