// tools/color-seed/src/ui.mjs — exploration-first wiring.
// Flow: 01 explore (roll/sliders repaint the whole page) → 02 save chips →
// 03 secondary palette derived from the selected chip.
import * as E from 'seed-engine';
import { snapGrid } from 'seed-snap';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LS_KEY = 'colorseed.saves.v1';

let state = {
  pair: { base: '#002427', text: '#9d5554' },
  seedHue: null, threshold: 3,
  locks: { base: false, text: false },
  cvd: '', selected: null, undo: [], picked: [],
};

// ---------- saves (in-memory first, localStorage best-effort — sandboxed
// artifact iframes may block storage; chips must still work per-session) ----
let saves = initSaves();
function initSaves() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    if (Array.isArray(raw)) {
      return raw.filter(s => s && s.pair && E.hexToRgb(s.pair.base) && E.hexToRgb(s.pair.text)).map(s => ({
        id: String(s.id ?? crypto.randomUUID()),
        ts: Number(s.ts) || 0,
        // normalize: stored strings may be shorthand/uppercase from old runs
        pair: { base: E.rgbToHex(E.hexToRgb(s.pair.base)), text: E.rgbToHex(E.hexToRgb(s.pair.text)) },
        threshold: [3, 4.5, 7].includes(Number(s.threshold)) ? Number(s.threshold) : 3,
        seedHue: Number.isFinite(Number(s.seedHue)) ? Number(s.seedHue) : null,
      }));
    }
  } catch { /* storage unavailable — session-only saves */ }
  return [];
}
function persist() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(saves)); $('saved-note').textContent = ''; }
  catch { $('saved-note').textContent = 'Storage is unavailable here — chips last for this session; the URL still encodes the current pair.'; }
}

// ---------- URL hash ----------
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const baseRgb = E.hexToRgb(p.get('base') || '');
  const textRgb = E.hexToRgb(p.get('text') || '');
  const base = baseRgb && E.rgbToHex(baseRgb); // normalized (shorthand/case)
  const text = textRgb && E.rgbToHex(textRgb);
  if (base && text) {
    state.pair = { base, text };
    const th = Number(p.get('th')); state.threshold = [3, 4.5, 7].includes(th) ? th : 3;
    const sh = p.get('sh'); const shNum = Number(sh);
    state.seedHue = sh === null || !Number.isFinite(shNum) ? null : shNum;
    $('threshold').value = String(state.threshold);
  }
}
let hashTimer;
function writeHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const p = new URLSearchParams({ base: state.pair.base.slice(1), text: state.pair.text.slice(1), th: String(state.threshold) });
    if (state.seedHue != null) p.set('sh', String(state.seedHue));
    // replaceState: rolls must not spam browser history
    try { history.replaceState(null, '', `#${p}`); } catch { /* sandboxed */ }
  }, 200);
}

function derived() {
  const { base, text } = state.pair;
  const pair = { base, text, contrast: E.wcagContrast(base, text) };
  const secondaries = E.deriveSecondaries(base, state.seedHue);
  return { pair, secondaries, semantic: E.assignSemantic(secondaries, base), dark: E.deriveDark(pair, { threshold: state.threshold }) };
}

// ---------- render ----------
function render() {
  const { base, text } = state.pair;
  const root = document.documentElement.style;
  root.setProperty('--seed-base', base);
  root.setProperty('--seed-text', text);
  $('page').style.filter = state.cvd ? `url(#cvd-${state.cvd})` : '';

  const ratio = E.wcagContrast(base, text);
  $('ratio-value').textContent = ratio.toFixed(2);
  $('ratio-level').textContent = E.wcagLevel(ratio);
  $('apca-line').textContent = `APCA Lc ${E.apcaLc(text, base)} · ${text} on ${base}` +
    (ratio >= state.threshold ? '' : ` · below threshold ${state.threshold}`);

  for (const key of ['base', 'text']) {
    const hexEl = $(`hex-${key}`);
    if (document.activeElement !== hexEl) hexEl.value = state.pair[key];
    const o = E.hexToOklch(state.pair[key]);
    // chroma slider max = real sRGB gamut edge at this L/H — a fixed 0.37 max
    // made the thumb snap back mid-drag whenever the gamut boundary was lower
    const cEl = $(`c-${key}`);
    cEl.max = Math.max(0.02, E.maxChromaFor(o.L, o.H)).toFixed(3);
    const vals = { l: o.L, c: o.C, h: o.H };
    for (const ch of ['l', 'c', 'h']) {
      const el = $(`${ch}-${key}`);
      // never fight the slider being dragged — that is the mid-drag "stop"
      if (document.activeElement !== el) el.value = vals[ch];
    }
    $(`lv-l-${key}`).textContent = o.L.toFixed(2);
    $(`lv-c-${key}`).textContent = o.C.toFixed(3);
    $(`lv-h-${key}`).textContent = `${Math.round(o.H)}°`;
    const lockEl = $(`lock-${key}`);
    lockEl.setAttribute('aria-pressed', String(state.locks[key]));
    lockEl.textContent = state.locks[key] ? 'Locked' : 'Lock';
  }

  renderSaved();
  renderPalette();
  writeHash();
  snapGrid();
  requestAnimationFrame(alignMasthead); // digits changed -> left bearing changed
  window.__seedState = structuredClone({ ...state, saves });
}

function renderSaved() {
  $('saved-count').textContent = saves.length ? `(${saves.length})` : '';
  $('saved-empty').hidden = saves.length > 0;
  $('saved').innerHTML = saves.map(s => `<div class="chipwrap">
    <button class="chip" style="background:${esc(s.pair.base)};color:${esc(s.pair.text)}" data-restore="${esc(s.id)}"
      aria-pressed="${state.selected === s.id}" aria-label="Select ${esc(s.pair.text)} on ${esc(s.pair.base)}">
      <span class="aa" aria-hidden="true">Aa</span><span class="hx">${esc(s.pair.base)}</span>
    </button>
    <button class="chip-del" data-del="${esc(s.id)}" aria-label="Delete saved pair ${esc(s.pair.base)}">×</button>
  </div>`).join('');
}

function renderPicked() {
  $('picked').innerHTML = state.picked.map(hex => {
    const ink = E.wcagContrast(hex, '#ffffff') >= E.wcagContrast(hex, '#000000') ? '#ffffff' : '#000000';
    return `<span class="chipwrap"><button class="pchip" style="background:${hex};color:${ink}" data-phex="${hex}" title="Copy ${hex}">${hex}</button><button class="chip-del" data-pdel="${hex}" aria-label="Remove picked ${hex}">×</button></span>`;
  }).join('');
}

function renderPalette() {
  const sel = saves.find(s => s.id === state.selected);
  $('palette-sum').textContent = sel ? `from ${sel.pair.base}` : '';
  renderPicked();
  if (!sel) {
    $('palette').innerHTML = '';
    $('palette-src').textContent = 'Select a saved chip above — shades and harmonies derive from it.';
    return;
  }
  const secondaries = E.deriveSecondaries(sel.pair.base, sel.seedHue);
  $('palette-src').textContent = `Derived from ${sel.pair.base} / ${sel.pair.text} · click a shade to pick it as a token · shift-click to use as text color.`;
  // One rule for every color — primary pair AND secondaries: a fade row and a
  // shade row, 100 = the exact color, ends near white / black. Each color is
  // ONE grid (label + 2 swatch rows) so the label centers on the pair (#88).
  const cells = (aria, scale) => scale.map(s =>
    `<button class="swatch" style="background:${s.hex}" data-hex="${s.hex}" title="${s.hex}" aria-label="${esc(aria)} ${s.name} ${s.hex}"></button>`
  ).join('');
  const group = (key, hex) =>
    `<div class="pgroup" role="group" aria-label="${esc(key)} scales"><span class="plabel">${esc(key)}</span>` +
    cells(`${key} fade`, E.fadeScale(hex)) + cells(`${key} shade`, E.shadeScale(hex)) + '</div>';
  const head = `<div class="prow phead" aria-hidden="true"><span class="plabel"></span>` +
    E.SCALE_NAMES.map(n => `<span class="pcol">${n}</span>`).join('') + '</div>';
  $('palette').innerHTML = head +
    group('base', sel.pair.base) +
    group('text', sel.pair.text) +
    secondaries.map(s => group(s.key, s.hex)).join('');
}

// ---------- actions ----------
function setPair(base, text, seedHue = state.seedHue) {
  state.pair = { base, text };
  state.seedHue = seedHue;
  render();
}

function pushUndo() {
  state.undo = [{ pair: { ...state.pair }, seedHue: state.seedHue }, ...state.undo].slice(0, 50);
}

function roll() {
  // raw Math.random is fine: exploration only — reproducibility lives in the saved hexes
  if (state.locks.base && state.locks.text) return;
  pushUndo();
  const threshold = state.threshold;
  if (state.locks.base) {
    // fresh random start (L/C/H all random), walked to contrast against the
    // locked base — the old negation start barely moved between rolls
    const r = E.derivePartner(state.pair.base, E.randomStart(), { threshold });
    setPair(state.pair.base, r.hex, state.seedHue);
  } else if (state.locks.text) {
    const r = E.derivePartner(state.pair.text, E.randomStart(), { threshold });
    setPair(r.hex, state.pair.text, E.seedHueOf(r.hex));
  } else {
    const seed = E.randomSeed();
    const r = E.derivePair(seed, { threshold });
    setPair(seed, r.text, E.seedHueOf(seed));
  }
}

function undo() {
  const prev = state.undo.shift();
  if (prev) setPair(prev.pair.base, prev.pair.text, prev.seedHue);
}

function saveCurrent() {
  const id = crypto.randomUUID();
  saves.unshift({ id, ts: Date.now(), pair: { ...state.pair }, seedHue: state.seedHue, threshold: state.threshold, algoVersion: E.ALGO_VERSION });
  state.selected = id;
  $('saved-d').open = true; // direct feedback: show the chip that was just kept
  persist();
  render();
}

// ---------- wiring ----------
function wire() {
  readHash(); render();

  $('roll').onclick = roll;
  $('roll-specimen').onclick = roll;
  $('reverse').onclick = () => { pushUndo(); setPair(state.pair.text, state.pair.base, E.hexToOklch(state.pair.text).C >= 0.01 ? E.hexToOklch(state.pair.text).H : state.seedHue); };
  $('save').onclick = saveCurrent;
  $('threshold').onchange = e => { state.threshold = Number(e.target.value); render(); };
  $('cvd').onchange = e => { state.cvd = e.target.value; render(); };

  for (const key of ['base', 'text']) {
    $(`lock-${key}`).onclick = () => { state.locks[key] = !state.locks[key]; render(); };
    $(`hex-${key}`).onchange = e => {
      const rgb = E.hexToRgb(e.target.value);
      if (rgb) {
        const v = E.rgbToHex(rgb); // NORMALIZED — the raw field text may carry
                                   // spaces/shorthand that breaks re-parsing
        pushUndo();
        setPair(key === 'base' ? v : state.pair.base, key === 'text' ? v : state.pair.text,
          key === 'base' ? E.seedHueOf(v) : state.seedHue);
      } else { e.target.value = state.pair[key]; }
    };
    let dragFresh = true; // one undo snapshot per drag, taken BEFORE the first move
    const fromSliders = () => {
      if (dragFresh) { pushUndo(); dragFresh = false; }
      const L = Number($(`l-${key}`).value), C = Number($(`c-${key}`).value), H = Number($(`h-${key}`).value);
      const hex = E.oklchToHex({ L, C, H });
      const sh = key === 'base' && C >= 0.01 ? H : state.seedHue;
      setPair(key === 'base' ? hex : state.pair.base, key === 'text' ? hex : state.pair.text, sh);
    };
    for (const ch of ['l', 'c', 'h']) {
      $(`${ch}-${key}`).oninput = fromSliders;
      $(`${ch}-${key}`).onchange = () => { dragFresh = true; $(`${ch}-${key}`).blur(); render(); }; // release → sync thumb to actual
    }
  }

  $('saved').onclick = e => {
    const rid = e.target.closest('[data-restore]')?.dataset.restore;
    const del = e.target.closest('[data-del]')?.dataset.del;
    if (rid) {
      const s = saves.find(x => x.id === rid);
      if (s) {
        pushUndo();
        state.selected = rid;
        state.threshold = s.threshold; $('threshold').value = String(s.threshold);
        setPair(s.pair.base, s.pair.text, s.seedHue);
      }
    }
    if (del) {
      saves = saves.filter(x => x.id !== del);
      if (state.selected === del) state.selected = null;
      persist(); render();
    }
  };

  $('palette').onclick = e => {
    const hex = e.target.dataset.hex; if (!hex) return;
    if (e.shiftKey) { pushUndo(); setPair(state.pair.base, hex); return; }
    if (!state.picked.includes(hex)) { state.picked.push(hex); render(); }
  };
  $('picked').onclick = e => {
    const del = e.target.dataset.pdel, hex = e.target.dataset.phex;
    if (del) { state.picked = state.picked.filter(h => h !== del); render(); }
    else if (hex) navigator.clipboard?.writeText(hex).catch(() => {});
  };

  $('export-open').onclick = () => { renderExport(); $('export').showModal(); };
  $('export-format').onchange = renderExport;
  $('export-copy').onclick = () => navigator.clipboard?.writeText($('export-out').textContent).catch(() => {});
  $('export-close').onclick = () => $('export').close();
  $('grid-toggle').onclick = e => {
    const on = $('guides').classList.toggle('on');
    e.target.setAttribute('aria-pressed', String(on));
  };
  $('about-open').onclick = () => $('about').showModal();
  $('about-close').onclick = () => $('about').close();

  addEventListener('keydown', e => {
    // never hijack keys inside interactive elements or open dialogs — Space
    // on a focused SAVE button must save, not roll (Codex review #2)
    if (e.target.closest('input, textarea, select, button, summary, dialog, [contenteditable]')) return;
    if (e.code === 'Space') { e.preventDefault(); roll(); }
    if (e.key === 'z' || e.key === 'Z') undo();
    if (e.key === 'l' || e.key === 'L') $('lock-base').click();
    if (e.key === 'g' || e.key === 'G') $('grid-toggle').click(); // one path: class + aria-pressed stay in sync
  });
  addEventListener('hashchange', () => { readHash(); render(); });
}

function renderExport() {
  const d = derived();
  const sel = saves.find(s => s.id === state.selected);
  const out = E.buildExports({
    pair: { ...state.pair, contrast: d.pair.contrast }, seedHue: state.seedHue,
    threshold: state.threshold, secondaries: d.secondaries, semantic: d.semantic, dark: d.dark,
    picked: state.picked,
    name: sel && sel.pair.base === state.pair.base && sel.pair.text === state.pair.text ? sel.pair.base : '',
    note: '',
  });
  $('export-out').textContent = out[$('export-format').value];
}

wire();

// Optical zero: put Aa's cap line exactly on the ratio's cap line, and align
// GLYPH INK (not the layout box) to the column grid horizontally — the first
// digit's left bearing pushes ink off the left column line, and Aa's right
// bearing pulls ink short of the right one. Measured per text (bearings differ
// per digit), not guessed: canvas TextMetrics gives the ink box.
function inkGaps(el) {
  const ctx = (inkGaps.ctx ??= document.createElement('canvas').getContext('2d'));
  const s = getComputedStyle(el);
  ctx.font = `${s.fontWeight} ${s.fontSize} "Inter", sans-serif`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
  const m = ctx.measureText(el.textContent);
  return { left: m.actualBoundingBoxLeft, right: m.width - m.actualBoundingBoxRight };
}
function alignMasthead() {
  const m = $('roll-specimen'), r = $('ratio-value');
  m.style.translate = '';
  r.style.marginLeft = '';
  // horizontal INK alignment applies everywhere. Vertical: full desktop pins
  // Aa's cap line to the ratio's; the SHRUNK side-by-side bands align Aa's
  // BOTTOM with the text block's bottom (Hiromi #102); stacked mobile leaves
  // the flow alone (dy would hoist Aa onto the digits — #100).
  const stacked = matchMedia('(max-width: 899px)').matches;
  const shrunk = matchMedia('(min-width: 900px) and (max-width: 1423px)').matches;
  r.style.marginLeft = `${inkGaps(r).left.toFixed(1)}px`; // ink start on the column line
  let dy = 0;
  if (shrunk) {
    const h = document.querySelector('.heromet').getBoundingClientRect();
    dy = h.bottom - m.getBoundingClientRect().bottom;
  } else if (!stacked) {
    dy = r.getBoundingClientRect().top - m.getBoundingClientRect().top;
  }
  const dx = inkGaps(m).right;                            // ink end on the right column line
  m.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
}
document.fonts?.ready.then(() => requestAnimationFrame(alignMasthead));
// fonts load lazily AFTER ready resolves at startup — realign when they land
document.fonts?.addEventListener?.('loadingdone', () => requestAnimationFrame(alignMasthead));
let alignTimer;
addEventListener('resize', () => { clearTimeout(alignTimer); alignTimer = setTimeout(alignMasthead, 100); });
