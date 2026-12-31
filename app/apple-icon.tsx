import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const card = (rotate: number, x: number, y: number, opacity: number, label?: string) => (
  <div
    style={{
      position: "absolute", left: x, top: y, width: 92, height: 114, borderRadius: 9,
      background: "#fbfaf7", opacity, transform: `rotate(${rotate}deg)`, display: "flex", justifyContent: "center",
      boxShadow: "0 10px 24px rgba(0,0,0,0.45)",
    }}
  >
    <div
      style={{
        marginTop: 10, width: 72, height: 70, borderRadius: 5, display: "flex", alignItems: "center", justifyContent: "center",
        background: "linear-gradient(135deg, #ffb36b 0%, #ff4f8b 50%, #8b5cff 100%)",
        color: "#160b12", fontSize: 40, fontWeight: 900, letterSpacing: -1,
      }}
    >
      {label}
    </div>
  </div>
);

/** The collager26 mark for home screens: a tossed pair of prints, the top one stamped "26". */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", position: "relative", display: "flex", background: "radial-gradient(circle at 50% 35%, #1d1730, #0b0a10 70%)" }}>
        {card(-14, 30, 30, 0.55)}
        {card(8, 56, 34, 1, "26")}
      </div>
    ),
    size,
  );
}
