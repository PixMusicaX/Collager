import type { Metadata, Viewport } from "next";
import { phantomFontVars } from "../fonts";
import "./royal.css";

export const metadata: Metadata = {
  title: "Royal · collager26",
  description: "Persona 5–style photo transition randomizer · 1080×1920",
};

export const viewport: Viewport = { themeColor: "#0b0b0b" };

export default function RoyalLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={phantomFontVars}>
      <body>{children}</body>
    </html>
  );
}
