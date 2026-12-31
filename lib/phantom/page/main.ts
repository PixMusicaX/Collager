import type { Cut, Photo, Settings, Slide, Weather } from './types';
import { WEATHERS } from '../hud';

const weatherIcon = (w: Weather) => WEATHERS.find((x) => x.id === w)?.label.split(' ')[0] ?? '';
import { TRANSITIONS, TRANSITION_MAP } from '../transitions';
import { CALENDAR_ID, Renderer, buildSlides, cutStart, photoStart, startsNewDay, totalDuration } from './renderer';
import { exportVideo, CancelledError } from './export';
import { addFontFiles, allFonts, loadFreeFonts, userFonts } from '../fonts';
import { mulberry32, randSeed } from '../util';
import { buildProjectFile, pickProjectFile, projectFileName, readProjectFile, saveBlob } from '../../projectFile';

/** What a Royal project file stores (photos travel as files beside it). */
interface SavedRoyal {
  settings: Settings;
  cuts: Cut[];
}

/**
 * Phantom Reel, as in the original app: binds to the page markup (see PhantomReelApp)
 * and returns a cleanup function.
 */
export function mountPhantomReel(): () => void {
  const ac = new AbortController();
  const signal = ac.signal;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const settings: Settings = {
    photoDur: 2.2,
    transDur: 0.8,
    fps: 30,
    kenBurns: true,
    accent: '#e60012',
    text: 'TAKE YOUR HEART',
    headlineFont: '',
    mixFallback: false,
    seed: randSeed(),
    bitrate: 20_000_000,
    pool: TRANSITIONS.map((t) => t.id),
    introOn: true,
    introText: 'SHOWTIME',
    outroOn: true,
    outroText: "THE SHOW'S OVER",
    hudDate: true,
    startDate: today(),
    startWeather: 'sun',
    captions: true,
    speaker: 'JOKER',
  };

  let photos: Photo[] = [];
  let cuts: Cut[] = [];
  let selectedId: string | null = null;
  let time = 0;
  let playing = false;
  let dirty = true;
  let busy = false;

  const view = $<HTMLCanvasElement>('view');
  const renderer = new Renderer(view.getContext('2d')!);

  const slides = (): Slide[] => buildSlides(photos, settings);
  const introOffset = () => (settings.introOn && photos.length ? 1 : 0);

  // ---------- cuts / randomization ----------

  /** Transitions available for ordinary cuts; the calendar is reserved for new-day photos. */
  const RANDOM_TRANSITIONS = TRANSITIONS.filter((t) => t.id !== CALENDAR_ID);

  function pickType(rng: () => number, avoid: string): string {
    const enabled = settings.pool.filter((id) => id !== CALENDAR_ID);
    const pool = enabled.length ? enabled : RANDOM_TRANSITIONS.map((t) => t.id);
    const options = pool.length > 1 ? pool.filter((id) => id !== avoid) : pool;
    return options[Math.floor(rng() * options.length)];
  }

  /** Deterministically (from the seed) assign every unlocked cut a transition and variation seed. */
  function assignCuts() {
    const rng = mulberry32(settings.seed);
    let prev = '';
    for (const c of cuts) {
      const type = pickType(rng, prev);
      const seed = Math.floor(rng() * 2 ** 31);
      if (!c.locked) {
        c.type = type;
        c.seed = seed;
      }
      prev = c.type;
    }
    enforceDayCuts();
  }

  /** A cut into a new-day photo is always the calendar, and the calendar is never used anywhere else. */
  function enforceDayCuts() {
    const sl = slides();
    cuts.forEach((c, i) => {
      if (startsNewDay(sl[i + 1])) {
        c.type = CALENDAR_ID;
        c.locked = false;
      } else if (c.type === CALENDAR_ID) {
        c.locked = false;
        c.type = pickType(mulberry32(c.seed), cuts[i - 1]?.type ?? '');
      }
    });
  }

  const newCut = (): Cut => ({ type: TRANSITIONS[0].id, seed: 1, locked: false });

  function syncCuts() {
    const want = Math.max(0, slides().length - 1);
    while (cuts.length < want) cuts.push(newCut());
    cuts.length = want;
  }

  // ---------- photos ----------

  const isHeicFile = (f: File) => /\.(heic|heif)$/i.test(f.name) || /^image\/hei[cf]/.test(f.type);

  /** Chrome/Edge can't decode HEIC, so convert it to JPEG with heic2any (lazy-loaded WASM). Safari decodes it natively. */
  async function heicToJpeg(f: File): Promise<Blob> {
    try {
      (await createImageBitmap(f)).close();
      return f;
    } catch { /* not natively supported */ }
    const heic2any = (await import('heic2any')).default;
    const out = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.92 });
    return Array.isArray(out) ? out[0] : out;
  }

  /** Decode one image file into a timeline photo. */
  async function loadPhoto(f: File): Promise<Photo> {
    const src: Blob = isHeicFile(f) ? await heicToJpeg(f) : f;
    let bmp = await createImageBitmap(src, { imageOrientation: 'from-image' });
    const sc = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
    if (sc < 1) {
      const small = await createImageBitmap(bmp, {
        resizeWidth: Math.round(bmp.width * sc),
        resizeHeight: Math.round(bmp.height * sc),
        resizeQuality: 'high',
      });
      bmp.close();
      bmp = small;
    }
    return {
      id: crypto.randomUUID(), name: f.name, bmp, thumb: URL.createObjectURL(src), kb: randSeed(), caption: '', dayStep: 0, weather: '', file: f,
    };
  }

  // ---------- projects ----------

  async function saveProject() {
    if (busy || !photos.length) return;
    try {
      const blob = buildProjectFile<SavedRoyal>('royal', { settings: { ...settings }, cuts: cuts.map((c) => ({ ...c })) }, photos.map((p) => ({
        id: p.id, name: p.name, type: p.file!.type, size: p.file!.size, file: p.file!,
        extra: { caption: p.caption, dayStep: p.dayStep, weather: p.weather, kb: p.kb },
      })));
      if (await saveBlob(blob, projectFileName('royal'))) status('Project saved.');
    } catch (e) {
      status(`Couldn't save: ${(e as Error).message}`);
    }
  }

  async function openProject() {
    if (busy) return;
    const file = await pickProjectFile();
    if (!file) return;
    if (photos.length && !window.confirm('Open this project? Your current one will be replaced (save it first if you want to keep it).')) return;
    try {
      const { manifest, files } = await readProjectFile<SavedRoyal>(file, 'royal');
      busy = true;
      const loaded: Photo[] = [];
      const failed: string[] = [];
      for (const [k, m] of manifest.media.entries()) {
        status(`Opening ${k + 1}/${manifest.media.length}…`);
        try {
          const ph = await loadPhoto(files.get(m.id)!);
          const x = (m.extra ?? {}) as Partial<Photo>;
          loaded.push({ ...ph, id: m.id, caption: x.caption ?? '', dayStep: x.dayStep ?? 0, weather: x.weather ?? '', kb: x.kb ?? ph.kb });
        } catch {
          failed.push(m.name);
        }
      }
      photos.forEach((p) => { URL.revokeObjectURL(p.thumb); p.bmp.close(); });
      photos = loaded;
      Object.assign(settings, manifest.state.settings);
      cuts = manifest.state.cuts.map((c) => ({ ...c }));
      syncCuts();
      selectedId = null;
      syncInputs();
      seek(0);
      busy = false;
      refresh();
      status(failed.length ? `Opened, but couldn't decode: ${failed.join(', ')}` : `Opened ${photos.length} photo(s).`);
    } catch (e) {
      busy = false;
      refresh();
      status(`Couldn't open: ${(e as Error).message}`);
    }
  }

  /** Put the current settings back into every control (after opening a project). */
  function syncInputs() {
    const val = (id: string, v: string) => { $<HTMLInputElement>(id).value = v; };
    const chk = (id: string, v: boolean) => { $<HTMLInputElement>(id).checked = v; };
    val('photoDur', String(settings.photoDur));
    val('transDur', String(settings.transDur));
    (['kenBurns', 'mixFallback', 'hudDate', 'captions', 'introOn', 'outroOn'] as const).forEach((k) => chk(k, settings[k]));
    (['text', 'speaker', 'introText', 'outroText', 'startDate'] as const).forEach((k) => val(k, settings[k]));
    val('fps', String(settings.fps));
    val('bitrate', String(settings.bitrate));
    val('accent', settings.accent);
    document.documentElement.style.setProperty('--red', settings.accent);
    val('seed', String(settings.seed));
    val('startWeather', settings.startWeather);
    const boxes = $('pool').querySelectorAll<HTMLInputElement>('input');
    RANDOM_TRANSITIONS.forEach((t, k) => { if (boxes[k]) boxes[k].checked = settings.pool.includes(t.id); });
    refreshFonts();
  }

  async function addPhotos(files: File[]) {
    const imgs = files
      .filter((f) => f.type.startsWith('image/') || isHeicFile(f))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!imgs.length) return;
    const hadPhotos = photos.length > 0;
    const failed: string[] = [];
    for (const [k, f] of imgs.entries()) {
      status(`Loading ${k + 1}/${imgs.length}${isHeicFile(f) ? ' (converting HEIC…)' : ''}`);
      try {
        photos.push(await loadPhoto(f));
      } catch (e) {
        console.warn('Could not load', f.name, e);
        failed.push(f.name);
      }
    }
    // Appending photos before an outro: keep the outro's cut at the end.
    if (hadPhotos && settings.outroOn && cuts.length) {
      const outroCut = cuts.pop()!;
      syncCuts();
      cuts[cuts.length - 1] = outroCut;
    } else syncCuts();
    assignCuts();
    refresh();
    status(failed.length ? `Couldn't decode: ${failed.join(', ')}` : `${photos.length} photo(s) loaded.`);
  }

  function removePhoto(i: number) {
    const [ph] = photos.splice(i, 1);
    URL.revokeObjectURL(ph.thumb);
    ph.bmp.close();
    if (selectedId === ph.id) selectedId = null;
    // Drop the cut that led into/out of the removed slide.
    const si = i + (settings.introOn ? 1 : 0);
    if (cuts.length) cuts.splice(Math.min(si, cuts.length - 1), 1);
    if (!photos.length) cuts = [];
    syncCuts();
    refresh();
  }

  function movePhoto(from: number, to: number) {
    if (from === to) return;
    const [ph] = photos.splice(from, 1);
    photos.splice(to, 0, ph);
    refresh();
  }

  // ---------- UI ----------

  function status(msg: string) {
    $('status').textContent = msg;
  }

  function duration() {
    return totalDuration(slides().length, settings);
  }

  function seek(t: number, play = false) {
    time = Math.max(0, Math.min(t, duration()));
    playing = play;
    dirty = true;
  }

  function refresh() {
    enforceDayCuts();
    time = Math.min(time, duration());
    dirty = true;
    renderTimeline();
    renderSelection();
    const d = duration();
    $('duration').textContent = photos.length
      ? `${photos.length} photos · ${d.toFixed(1)}s · ${Math.ceil(d * settings.fps)} frames`
      : 'No photos yet.';
    ($('render') as HTMLButtonElement).disabled = busy || !photos.length;
  }

  function renderSelection() {
    const ph = photos.find((p) => p.id === selectedId);
    const cap = $<HTMLTextAreaElement>('caption');
    cap.disabled = !ph;
    cap.value = ph?.caption ?? '';
    const newDay = $<HTMLInputElement>('newDay');
    const dayStep = $<HTMLInputElement>('dayStep');
    newDay.disabled = !ph;
    newDay.checked = !!ph?.dayStep;
    dayStep.disabled = !ph?.dayStep;
    dayStep.value = String(ph?.dayStep || 1);
    const weather = $<HTMLSelectElement>('photoWeather');
    weather.disabled = !ph;
    weather.value = ph?.weather ?? '';
    $('selInfo').textContent = ph
      ? `#${photos.indexOf(ph) + 1} · ${ph.name}`
      : 'Click a photo in the timeline to give it a caption or start a new day.';
  }

  function renderTimeline() {
    const tl = $('timeline');
    tl.innerHTML = '';
    if (!photos.length) {
      tl.innerHTML = '<div class="empty">Your timeline is empty — add some photos. Drag thumbnails to reorder, click a transition to preview it.</div>';
      return;
    }
    let dragFrom = -1;
    const off = introOffset();
    slides().forEach((sl, si) => {
      const card = document.createElement('div');
      if (sl.kind !== 'photo') {
        card.className = `card title-card ${sl.kind}`;
        card.innerHTML = `<span>${sl.kind === 'intro' ? 'INTRO' : 'OUTRO'}</span>`;
        card.title = sl.kind === 'intro' ? settings.introText : settings.outroText;
        card.addEventListener('click', () => seek(photoStart(si, settings)));
      } else {
        const ph = sl.photo;
        const i = si - off;
        card.className = 'card' + (ph.id === selectedId ? ' selected' : '');
        card.draggable = true;
        card.title = ph.name;
        card.innerHTML = `<img alt=""><span class="idx">${i + 1}</span><button class="rm" title="Remove">×</button>${ph.caption ? '<span class="has-cap">💬</span>' : ''}${ph.dayStep ? `<span class="day-badge">📅+${ph.dayStep}</span>` : ''}${ph.weather ? `<span class="wx-badge">${weatherIcon(ph.weather)}</span>` : ''}`;
        card.querySelector('img')!.src = ph.thumb;
        card.addEventListener('click', () => {
          selectedId = ph.id;
          seek(photoStart(si, settings));
          renderTimeline();
          renderSelection();
          $('caption').focus();
        });
        card.querySelector('.rm')!.addEventListener('click', (e) => {
          e.stopPropagation();
          removePhoto(i);
        });
        card.addEventListener('dragstart', (e) => {
          dragFrom = i;
          card.classList.add('dragging');
          e.dataTransfer!.effectAllowed = 'move';
          e.dataTransfer!.setData('text/x-photo', String(i));
        });
        card.addEventListener('dragend', () => card.classList.remove('dragging'));
        card.addEventListener('dragover', (e) => {
          if (dragFrom < 0) return;
          e.preventDefault();
          card.classList.add('drop-target');
        });
        card.addEventListener('dragleave', () => card.classList.remove('drop-target'));
        card.addEventListener('drop', (e) => {
          if (dragFrom < 0) return;
          e.preventDefault();
          e.stopPropagation();
          movePhoto(dragFrom, i);
        });
      }
      tl.append(card);
      if (si < cuts.length) tl.append(cutChip(si));
    });
  }

  function cutChip(i: number): HTMLElement {
    const c = cuts[i];
    const dayCut = startsNewDay(slides()[i + 1]);
    const el = document.createElement('div');
    el.className = 'cut' + (dayCut ? ' day' : c.locked ? ' locked' : '');

    const name = document.createElement('button');
    name.className = 'cut-name';
    name.textContent = dayCut ? '📅 Calendar' : (c.locked ? '🔒 ' : '') + (TRANSITION_MAP[c.type]?.name ?? c.type);
    name.title = 'Preview this transition';
    name.onclick = () => seek(cutStart(i, settings) - 0.35, true);

    const sel = document.createElement('select');
    if (dayCut) {
      sel.innerHTML = '<option>New day</option>';
      sel.disabled = true;
      sel.title = 'Cuts into a new-day photo always use the calendar';
    } else {
      sel.innerHTML = '<option value="">🎲 Random</option>' + RANDOM_TRANSITIONS.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
      sel.value = c.locked ? c.type : '';
    }
    sel.onchange = () => {
      if (sel.value) {
        c.type = sel.value;
        c.locked = true;
      } else {
        c.locked = false;
        assignCuts();
      }
      renderTimeline();
      seek(cutStart(i, settings) - 0.35, true);
    };

    const reroll = document.createElement('button');
    reroll.className = 'reroll';
    reroll.textContent = '↻ reroll';
    reroll.title = 'New variation for this cut only';
    reroll.onclick = () => {
      const rng = mulberry32(randSeed());
      c.seed = Math.floor(rng() * 2 ** 31);
      if (!c.locked && !dayCut) c.type = pickType(rng, cuts[i - 1]?.type ?? '');
      renderTimeline();
      seek(cutStart(i, settings) - 0.35, true);
    };

    el.append(name, sel, reroll);
    return el;
  }

  function bindSettings() {
    const num = (id: 'photoDur' | 'transDur') => {
      const el = $<HTMLInputElement>(id);
      el.value = String(settings[id]);
      el.addEventListener('change', () => {
        const v = parseFloat(el.value);
        if (Number.isFinite(v) && v > 0) settings[id] = v;
        el.value = String(settings[id]);
        refresh();
      });
    };
    num('photoDur');
    num('transDur');

    type BoolKey = 'kenBurns' | 'mixFallback' | 'hudDate' | 'captions';
    const bool = (id: BoolKey) => {
      const el = $<HTMLInputElement>(id);
      el.checked = settings[id];
      el.onchange = () => { settings[id] = el.checked; dirty = true; };
    };
    (['kenBurns', 'mixFallback', 'hudDate', 'captions'] as const).forEach(bool);

    type TextKey = 'text' | 'speaker' | 'introText' | 'outroText' | 'startDate';
    const txt = (id: TextKey) => {
      const el = $<HTMLInputElement>(id);
      el.value = settings[id];
      el.oninput = () => { settings[id] = el.value; dirty = true; };
    };
    (['text', 'speaker', 'introText', 'outroText', 'startDate'] as const).forEach(txt);

    // Intro/outro add or remove a slide, so the cut list has to shift with them.
    const slideToggle = (id: 'introOn' | 'outroOn') => {
      const el = $<HTMLInputElement>(id);
      el.checked = settings[id];
      el.onchange = () => {
        settings[id] = el.checked;
        if (photos.length) {
          if (id === 'introOn') el.checked ? cuts.unshift(newCut()) : cuts.shift();
          syncCuts();
          assignCuts();
        }
        refresh();
      };
    };
    slideToggle('introOn');
    slideToggle('outroOn');

    const fps = $<HTMLSelectElement>('fps');
    fps.value = String(settings.fps);
    fps.onchange = () => { settings.fps = +fps.value; refresh(); };

    const br = $<HTMLSelectElement>('bitrate');
    br.value = String(settings.bitrate);
    br.onchange = () => (settings.bitrate = +br.value);

    const accent = $<HTMLInputElement>('accent');
    accent.value = settings.accent;
    accent.oninput = () => { settings.accent = accent.value; document.documentElement.style.setProperty('--red', accent.value); dirty = true; };

    const seed = $<HTMLInputElement>('seed');
    seed.value = String(settings.seed);
    seed.onchange = () => {
      const v = parseInt(seed.value, 10);
      if (Number.isFinite(v) && v >= 0) settings.seed = v;
      seed.value = String(settings.seed);
      assignCuts();
      refresh();
    };

    const cap = $<HTMLTextAreaElement>('caption');
    cap.oninput = () => {
      const ph = photos.find((p) => p.id === selectedId);
      if (!ph) return;
      const hadCap = !!ph.caption;
      ph.caption = cap.value;
      dirty = true;
      if (hadCap !== !!ph.caption) renderTimeline();
    };

    // New day: changes the date from this photo on and forces the calendar transition into it.
    const newDay = $<HTMLInputElement>('newDay');
    const dayStep = $<HTMLInputElement>('dayStep');
    const setDayStep = (v: number) => {
      const ph = photos.find((p) => p.id === selectedId);
      if (!ph) return;
      ph.dayStep = Math.max(0, Math.min(14, Math.round(v) || 0));
      refresh();
      const si = slides().findIndex((sl) => sl.kind === 'photo' && sl.photo === ph);
      if (ph.dayStep && si > 0) seek(cutStart(si - 1, settings) - 0.35, true);
    };
    newDay.onchange = () => setDayStep(newDay.checked ? +dayStep.value || 1 : 0);
    dayStep.onchange = () => setDayStep(+dayStep.value || 1);

    // Weather: a start value, then per-photo changes that stick until the next change.
    const wxOptions = WEATHERS.map((w) => `<option value="${w.id}">${w.label}</option>`).join('');
    const startWx = $<HTMLSelectElement>('startWeather');
    startWx.innerHTML = wxOptions;
    startWx.value = settings.startWeather;
    startWx.onchange = () => { settings.startWeather = startWx.value as Weather; dirty = true; };
    const photoWx = $<HTMLSelectElement>('photoWeather');
    photoWx.innerHTML = '<option value="">— keep previous —</option>' + wxOptions;
    photoWx.onchange = () => {
      const ph = photos.find((p) => p.id === selectedId);
      if (!ph) return;
      ph.weather = photoWx.value as Weather | '';
      renderTimeline();
      dirty = true;
    };

    const pool = $('pool');
    pool.innerHTML = '';
    for (const t of RANDOM_TRANSITIONS) {
      const l = document.createElement('label');
      l.innerHTML = `<input type="checkbox" checked> ${t.name}`;
      l.querySelector('input')!.onchange = () => {
        const boxes = pool.querySelectorAll<HTMLInputElement>('input');
        settings.pool = RANDOM_TRANSITIONS.filter((_, k) => boxes[k].checked).map((x) => x.id);
        assignCuts();
        refresh();
      };
      pool.append(l);
    }
    const note = document.createElement('div');
    note.className = 'info pool-note';
    note.textContent = '📅 Calendar plays automatically when a photo starts a new day.';
    pool.append(note);

    $('randomize').onclick = () => {
      settings.seed = randSeed();
      seed.value = String(settings.seed);
      assignCuts();
      refresh();
      seek(0, photos.length > 0);
    };
  }

  function refreshFonts() {
    const sel = $<HTMLSelectElement>('headline');
    const families = allFonts().map((f) => f.label);
    const mine = userFonts.map((f) => f.label);
    sel.innerHTML = families.map((f) => `<option value="${f}">${f}${mine.includes(f) ? '' : ' (free)'}</option>`).join('');
    if (!settings.headlineFont || !families.includes(settings.headlineFont)) settings.headlineFont = families[0];
    sel.value = settings.headlineFont;
    sel.onchange = () => { settings.headlineFont = sel.value; dirty = true; };
    $('fontList').textContent = userFonts.length
      ? `Loaded: ${mine.join(', ')}`
      : 'No Persona fonts loaded — using free lookalikes. Add your own font files here.';
    dirty = true;
  }

  function bindInputs() {
    $('projOpen').onclick = () => void openProject();
    $('projSave').onclick = () => void saveProject();
    const fileIn = $<HTMLInputElement>('fileIn');
    fileIn.onchange = () => {
      addPhotos(Array.from(fileIn.files ?? []));
      fileIn.value = '';
    };
    const drop = $('drop');
    const isFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    for (const target of [drop, document.body]) {
      target.addEventListener('dragover', (e: DragEvent) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        drop.classList.add('over');
      }, { signal });
      target.addEventListener('dragleave', () => drop.classList.remove('over'), { signal });
      target.addEventListener('drop', (e: DragEvent) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        drop.classList.remove('over');
        addPhotos(Array.from(e.dataTransfer!.files));
      }, { signal });
    }

    const fontIn = $<HTMLInputElement>('fontIn');
    fontIn.onchange = async () => {
      try {
        await addFontFiles(Array.from(fontIn.files ?? []));
      } catch (e) {
        status(`Font failed to load: ${(e as Error).message}`);
      }
      fontIn.value = '';
      refreshFonts();
    };

    const playBtn = $('play');
    playBtn.onclick = () => {
      if (!photos.length) return;
      if (time >= duration()) time = 0;
      playing = !playing;
    };
    const scrub = $<HTMLInputElement>('scrub');
    scrub.oninput = () => seek(+scrub.value * duration());
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      const typing = t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;
      if (e.code === 'Space' && !typing) {
        e.preventDefault();
        playBtn.click();
      }
    }, { signal });

    $('render').onclick = render;
  }

  // ---------- render / export ----------

  async function render() {
    if (!photos.length || busy) return;
    busy = true;
    playing = false;
    const btns = ['render', 'randomize'].map((id) => $<HTMLButtonElement>(id));
    btns.forEach((b) => (b.disabled = true));
    const cancelBtn = $('cancel');
    const cancel = { requested: false };
    cancelBtn.hidden = false;
    cancelBtn.onclick = () => (cancel.requested = true);
    const prog = $<HTMLProgressElement>('prog');
    const started = performance.now();
    const sl = slides();

    try {
      const { blob, ext } = await exportVideo({
        canvas: view,
        fps: settings.fps,
        duration: duration(),
        bitrate: settings.bitrate,
        drawFrame: (t) => renderer.render(t, sl, cuts, settings),
        onProgress: (f) => {
          prog.value = f;
          status(`Rendering… ${Math.round(f * 100)}%`);
        },
        cancel,
      });
      const name = `collager26-royal-${settings.seed}.${ext}`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      status(`Saved ${name} — ${(blob.size / 1e6).toFixed(1)} MB in ${((performance.now() - started) / 1000).toFixed(1)}s`);
    } catch (e) {
      status(e instanceof CancelledError ? 'Render cancelled.' : `Render failed: ${(e as Error).message ?? e}`);
      if (!(e instanceof CancelledError)) console.error(e);
    } finally {
      busy = false;
      cancelBtn.hidden = true;
      prog.value = 0;
      btns.forEach((b) => (b.disabled = false));
      refresh();
    }
  }

  // ---------- loop ----------

  let last = performance.now();
  function tick(now: number) {
    if (signal.aborted) return;
    const dt = (now - last) / 1000;
    last = now;
    if (!busy) {
      const d = duration();
      if (playing && d > 0) {
        time += dt;
        if (time >= d) time = 0;
        dirty = true;
      }
      if (dirty) {
        renderer.render(time, slides(), cuts, settings);
        dirty = false;
        $<HTMLInputElement>('scrub').value = String(d ? time / d : 0);
        $('time').textContent = `${time.toFixed(1)}s / ${d.toFixed(1)}s`;
      }
      $('play').textContent = playing ? '❚❚' : '▶';
    }
    requestAnimationFrame(tick);
  }

  async function init() {
    bindSettings();
    bindInputs();
    refresh();
    requestAnimationFrame(tick);
    await loadFreeFonts();
    if (!signal.aborted) refreshFonts();
  }

  init();

  if (process.env.NODE_ENV !== 'production') {
    // Console helper for inspecting frames: __reel.frame(t), __reel.cuts[0].type = 'shatter'
    Object.assign(window, {
      __reel: {
        settings, cuts: () => cuts, photos: () => photos, stop: () => (playing = false),
        frame: (t: number) => renderer.render(t, slides(), cuts, settings),
      },
    });
  }

  return () => {
    ac.abort();
    photos.forEach((ph) => { URL.revokeObjectURL(ph.thumb); ph.bmp.close(); });
  };
}
