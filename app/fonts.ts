import { Anton, Archivo_Black, Bangers, Bebas_Neue, Inter, Oswald, Pacifico, Permanent_Marker, Playfair_Display, Space_Mono } from "next/font/google";

export const inter = Inter({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700", "800"], variable: "--font-sans" });
export const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500", "600"], style: ["normal", "italic"], variable: "--font-serif" });
export const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-mono" });
export const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });
export const pacifico = Pacifico({ subsets: ["latin"], weight: "400", variable: "--font-script" });
// Royal's lettering (free lookalikes).
export const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", variable: "--p5-archivo" });
export const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", variable: "--p5-bebas" });
export const bangers = Bangers({ subsets: ["latin"], weight: "400", variable: "--p5-bangers" });
export const oswald = Oswald({ subsets: ["latin"], weight: "700", variable: "--p5-oswald" });
export const marker = Permanent_Marker({ subsets: ["latin"], weight: "400", variable: "--p5-marker" });

export const studioFontVars = [inter, playfair, mono, anton, pacifico, archivo].map((f) => f.variable).join(" ");
export const phantomFontVars = [inter, anton, archivo, bebas, bangers, oswald, marker].map((f) => f.variable).join(" ");
