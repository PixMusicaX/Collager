import Link from "next/link";
import "./app-nav.css";

export const APPS = [
  { id: "home", label: "Home", href: "/" },
  { id: "default", label: "Default", href: "/default" },
  { id: "nest", label: "Nest", href: "/nest" },
  { id: "travel", label: "Travel", href: "/travel" },
  { id: "royal", label: "Royal", href: "/royal" },
] as const;

export type AppId = (typeof APPS)[number]["id"];

/**
 * The navbar, the same on every page: text tabs in the middle of the header,
 * the current one underlined in that page's colour.
 */
export function AppNav({ current }: { current: AppId }) {
  return (
    <nav className="app-tabs" data-page={current} aria-label="Pages">
      {APPS.map((a) => (
        <Link key={a.id} href={a.href} className={a.id === current ? "on" : ""} aria-current={a.id === current ? "page" : undefined}>
          {a.label}
        </Link>
      ))}
    </nav>
  );
}
