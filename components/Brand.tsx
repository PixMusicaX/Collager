/** The collager25 mark: a tossed pair of prints, the top one stamped "25". */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="c25-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb36b" />
          <stop offset="0.5" stopColor="#ff4f8b" />
          <stop offset="1" stopColor="#8b5cff" />
        </linearGradient>
      </defs>
      <g transform="rotate(-14 24 24)" opacity="0.55">
        <rect x="9" y="7" width="26" height="32" rx="3" fill="#f5f1ea" />
        <rect x="12" y="10" width="20" height="19" rx="1.5" fill="url(#c25-grad)" />
      </g>
      <g transform="rotate(8 24 24)">
        <rect x="13" y="8" width="26" height="32" rx="3" fill="#fbfaf7" />
        <rect x="16" y="11" width="20" height="19" rx="1.5" fill="url(#c25-grad)" />
        <text x="26" y="25.5" textAnchor="middle" style={{ fontFamily: "var(--font-display), Impact, sans-serif" }} fontSize="12" fill="#160b12">25</text>
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark" aria-label="collager25">
      <span className="wm-word">collager</span>
      <span className="wm-25">25</span>
    </span>
  );
}
