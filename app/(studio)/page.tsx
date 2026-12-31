import Link from "next/link";
import { AppNav } from "@/components/AppNav";
import { LogoMark, Wordmark } from "@/components/Brand";
import "./home.css";

const STUDIOS = [
  {
    id: "default",
    href: "/default",
    name: "Default",
    kicker: "Reels & stills",
    blurb:
      "Drop in up to 100 photos and clips. The Director cuts them into collage scenes with a palette-synced backdrop, story text and vibes, or lays them all out in one living still.",
    bullets: ["9 collage layouts", "Story-style text", "PNG or MP4 export"],
  },
  {
    id: "nest",
    href: "/nest",
    name: "Nest",
    kicker: "Zoom-out video",
    blurb:
      "Each photo holds the whole previous frame as a window, then snaps it smaller step by step: a recursive zoom-out in portrait, square or landscape.",
    bullets: ["Stepped or smooth", "Per-photo framing", "3 frame sizes"],
  },
  {
    id: "royal",
    href: "/royal",
    name: "Royal",
    kicker: "Transition randomizer",
    blurb:
      "Bold, comic-style cuts between your photos. Randomize the whole reel, lock the cuts you love, reroll the rest, and add HUD, captions and ransom-note cards.",
    bullets: ["Lock & reroll cuts", "Intro/outro cards", "Up to 60 fps"],
  },
] as const;

const STEPS = [
  { n: "01", title: "Import", text: "JPG, PNG, WebP, HEIC, MP4, MOV or WebM, straight from your device." },
  { n: "02", title: "Direct", text: "Let the app pick the rhythm, or rearrange scenes, layouts and text yourself." },
  { n: "03", title: "Export", text: "Frame-accurate H.264 at 30 or 60 fps, sized for stories and reels." },
];

export default function HomePage() {
  return (
    <div className="home">
      <header className="topbar home-top">
        <Link href="/" className="brand" aria-label="collager26 home">
          <LogoMark />
          <div>
            <h1><Wordmark /></h1>
            <p>100 frames · one story</p>
          </div>
        </Link>
        <AppNav current="home" />
        <div className="top-actions">
          <Link href="/default" className="primary">Open studio</Link>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Made in your browser · nothing uploaded</p>
            <h2>
              Turn a camera roll into <em>one story.</em>
            </h2>
            <p className="lede">
              Collager turns up to 100 photos and clips into 1080×1920 reels, living collages and nested zoom-out
              videos, with text, color and motion that feel edited by hand.
            </p>
            <div className="hero-ctas">
              <Link href="/default" className="primary big">Start a collage</Link>
              <a href="#studios" className="ghost-pill">See the studios</a>
            </div>
          </div>

          <div className="hero-art" aria-hidden>
            <div className="phone">
              <div className="print p1"><i /></div>
              <div className="print p2"><i /></div>
              <div className="print p3"><i /></div>
              <span className="phone-caption">summer, in 100 frames</span>
            </div>
          </div>
        </section>

        <section id="studios" className="studios">
          <h2 className="section-title">Three studios, one toolkit</h2>
          <div className="studio-grid">
            {STUDIOS.map((s) => (
              <Link key={s.id} href={s.href} className={`studio-card card-${s.id}`}>
                <div className={`card-art art-${s.id}`} aria-hidden>
                  {s.id === "default" && (<><i /><i /><i /><i /></>)}
                  {s.id === "nest" && (<i><i><i><i /></i></i></i>)}
                  {s.id === "royal" && (<><i /><b>CUT!</b></>)}
                </div>
                <p className="card-kicker">{s.kicker}</p>
                <h3>{s.name}</h3>
                <p className="card-blurb">{s.blurb}</p>
                <ul>
                  {s.bullets.map((b) => <li key={b}>{b}</li>)}
                </ul>
                <span className="card-go">Open {s.name} →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="steps">
          {STEPS.map((s) => (
            <div key={s.n} className="step">
              <span className="step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          ))}
        </section>

        <section className="private">
          <h2>Your photos never leave your device.</h2>
          <p>
            Everything is decoded, rendered and encoded locally. Save a project as one <code>.c26</code> file and
            reopen it exactly as you left it.
          </p>
          <Link href="/default" className="primary big">Open the studio</Link>
        </section>
      </main>

      <footer className="home-foot">
        <span>collager26</span>
        <span>100 frames · one story</span>
      </footer>
    </div>
  );
}
