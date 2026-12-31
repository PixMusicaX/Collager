"use client";

import { useEffect } from "react";
import { mountPhantomReel } from "@/lib/phantom/page/main";
import { AppNav } from "./AppNav";

/** Royal (formerly Phantom Reel): the original markup (LifeGoesOn/index.html); main.ts binds to it by id. */
const MARKUP = `
<main>
  <aside id="controls">
    <label class="drop" id="drop">
      <strong>+ ADD PHOTOS</strong>
      <small>drop images here or click</small>
      <input type="file" id="fileIn" accept="image/*,.heic,.heif" multiple hidden />
    </label>

    <div class="actions">
      <button class="btn" id="randomize">🎲 RANDOMIZE</button>
      <button class="btn red" id="render">▶ RENDER</button>
    </div>
    <div class="actions project-actions">
      <button class="btn" id="projOpen" title="Open a saved project (.c26)">📂 OPEN</button>
      <button class="btn" id="projSave" title="Save this project with its photos">💾 SAVE</button>
    </div>
    <div class="render-status">
      <progress id="prog" max="1" value="0"></progress>
      <span id="status">Ready.</span>
      <button class="link" id="cancel" hidden>cancel</button>
    </div>

    <fieldset>
      <legend>Selected photo</legend>
      <div class="info" id="selInfo"></div>
      <textarea id="caption" rows="3" maxlength="140" placeholder="Dialogue caption for this photo…" disabled></textarea>
      <label class="row"><input type="checkbox" id="newDay" disabled /> 📅 New day starts at this photo</label>
      <label>Days later <input type="number" id="dayStep" min="1" max="14" step="1" value="1" disabled /></label>
      <label>Weather from here <select id="photoWeather" disabled></select></label>
    </fieldset>

    <fieldset>
      <legend>In-game HUD</legend>
      <label class="row"><input type="checkbox" id="hudDate" /> Date &amp; weather widget</label>
      <label>Start date <input type="date" id="startDate" /></label>
      <label>Start weather <select id="startWeather"></select></label>
      <label class="row"><input type="checkbox" id="captions" /> Dialogue box captions</label>
      <label>Speaker name <input type="text" id="speaker" maxlength="20" /></label>
    </fieldset>

    <fieldset>
      <legend>Intro / Outro</legend>
      <label class="row"><input type="checkbox" id="introOn" /> Intro title card</label>
      <label>Intro text <input type="text" id="introText" maxlength="40" /></label>
      <label class="row"><input type="checkbox" id="outroOn" /> Outro card</label>
      <label>Outro text <input type="text" id="outroText" maxlength="40" /></label>
    </fieldset>

    <fieldset>
      <legend>Timing</legend>
      <label>Seconds per photo <input type="number" id="photoDur" min="0.3" max="20" step="0.1" /></label>
      <label>Transition length <input type="number" id="transDur" min="0.2" max="5" step="0.05" /></label>
      <label>Frame rate
        <select id="fps"><option value="30">30 fps</option><option value="60">60 fps</option></select>
      </label>
      <label class="row"><input type="checkbox" id="kenBurns" /> Ken Burns drift</label>
      <div class="info" id="duration"></div>
    </fieldset>

    <fieldset>
      <legend>Style</legend>
      <label>Accent color <input type="color" id="accent" /></label>
      <label>Card / ransom text <input type="text" id="text" maxlength="40" /></label>
      <label>Seed <input type="number" id="seed" min="0" step="1" /></label>
      <label>Quality
        <select id="bitrate">
          <option value="12000000">12 Mbps</option>
          <option value="20000000">20 Mbps</option>
          <option value="40000000">40 Mbps (editing)</option>
        </select>
      </label>
    </fieldset>

    <fieldset>
      <legend>Random pool</legend>
      <div id="pool" class="pool"></div>
    </fieldset>

    <fieldset>
      <legend>Fonts</legend>
      <label>Headline font <select id="headline"></select></label>
      <label class="row"><input type="checkbox" id="mixFallback" /> Mix free fonts into ransom letters</label>
      <label class="btn small" for="fontIn">+ ADD FONT FILES</label>
      <input type="file" id="fontIn" accept=".ttf,.otf,.woff,.woff2" multiple hidden />
      <div class="info" id="fontList"></div>
    </fieldset>
  </aside>

  <section id="stage">
    <div class="frame"><canvas id="view" width="1080" height="1920"></canvas></div>
    <div class="transport">
      <button class="btn small" id="play">▶</button>
      <input type="range" id="scrub" min="0" max="1" step="0.001" value="0" />
      <span id="time">0.0s</span>
    </div>
  </section>
</main>

<section id="timeline"></section>
`;

export function PhantomReelApp() {
  useEffect(() => mountPhantomReel(), []);
  return (
    <>
      <header className="brand">
        <div className="brand-id">
          <h1><span className="r solo">ROYAL</span></h1>
          <p>Persona 5 transition randomizer · 1080×1920</p>
        </div>
        <AppNav current="royal" />
        <div className="brand-end" aria-hidden />
      </header>
      <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: MARKUP }} />
    </>
  );
}
