// tools/color-seed/src/engine.mjs
// Seed engine — pure functions only, no DOM.
// OKLab math: Björn Ottosson reference constants (public). WCAG 2.x formulas.
// APCA: official apca-w3 package (unmodified; see vendor/ and About NOTICE).

import { APCAcontrast, sRGBtoY } from 'apca-w3';

export const ALGO_VERSION = 6;

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(rgb) {
  const c = v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

export const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const delin = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.sign(c) * Math.abs(c) ** (1 / 2.4) - 0.055) * 255;

export function rgbToOklch([r, g, b]) {
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  let H = Math.atan2(bb, a) * 180 / Math.PI;
  if (H < 0) H += 360;
  return { L, C: Math.hypot(a, bb), H };
}
export const hexToOklch = hex => rgbToOklch(hexToRgb(hex));

export function oklchToRgbUnclamped({ L, C, H }) {
  const a = C * Math.cos(H * Math.PI / 180), bb = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3;
  return [
    delin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    delin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    delin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}
export const inGamut = rgb => rgb.every(v => v >= -0.001 && v <= 255.001);

export function clampToGamut(oklch) {
  const o = { ...oklch, L: Math.min(1, Math.max(0, oklch.L)), C: Math.max(0, oklch.C) };
  if (inGamut(oklchToRgbUnclamped(o))) return o;
  let lo = 0, hi = o.C;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToRgbUnclamped({ ...o, C: mid }))) lo = mid; else hi = mid;
  }
  return { ...o, C: lo };
}
export const oklchToHex = oklch => rgbToHex(oklchToRgbUnclamped(clampToGamut(oklch)));

export function wcagLuminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function wcagContrast(h1, h2) {
  const [hi, lo] = [wcagLuminance(h1), wcagLuminance(h2)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

export const wcagLevel = r => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA Large' : 'Fail');

export function negate(hex) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex([255 - r, 255 - g, 255 - b]);
}

export function apcaLc(textHex, bgHex) {
  const lc = APCAcontrast(sRGBtoY(hexToRgb(textHex)), sRGBtoY(hexToRgb(bgHex)));
  return Math.round(Number(lc) * 10) / 10;
}

export const MID_C = 0.11, STEP_C = 0.02, STEP_L = 1 / 16, MAX_ITER = 64;

export function randomSeed(rng = Math.random) {
  return rgbToHex([rng() * 256, rng() * 256, rng() * 256].map(v => Math.min(255, Math.floor(v))));
}

export function seedHueOf(hex, rng = Math.random) {
  const { C, H } = hexToOklch(hex);
  return C < 0.01 ? Math.floor(rng() * 360) : H;
}

export function derivePair(seedHex, { threshold = 3, hueOffset = 0 } = {}) {
  const base = rgbToHex(hexToRgb(seedHex));
  const neg = hexToOklch(negate(base));
  const H = (neg.H + hueOffset + 360) % 360;  // hueOffset=0 は従来出力と完全一致（後方互換）
  const dirL = neg.L < 0.5 ? 1 : -1;          // 暗い反転色は明るく、明るければ暗く
  const dirC = neg.C < MID_C ? 1 : -1;        // MID_C へ平均回帰
  let sign = 1, best = null;
  for (let i = 1; i <= MAX_ITER; i++) {
    const L = Math.min(1, Math.max(0, neg.L + sign * dirL * i * STEP_L));
    const C = Math.max(0, neg.C + sign * dirC * i * STEP_C);
    const hex = oklchToHex({ L, C, H });
    const contrast = wcagContrast(base, hex);
    if (!best || contrast > best.contrast) best = { hex, contrast };
    if (contrast >= threshold) return { base, text: hex, contrast, met: true, iterations: i };
    if (L === 0 || L === 1) sign = -sign;     // 端に張り付いたら方向反転
  }
  return { base, text: best.hex, contrast: best.contrast, met: false, iterations: MAX_ITER };
}

// Max chroma still inside sRGB for a given L/H (binary search on the gamut edge).
export function maxChromaFor(L, H) {
  let lo = 0, hi = 0.4;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToRgbUnclamped({ L, C: mid, H }))) lo = mid; else hi = mid;
  }
  return lo;
}

// Generic contrast walk: start anywhere in OKLCH, move lightness away from the
// fixed color (mean-reverting chroma, hello-color lineage) until the WCAG
// threshold is met. Used for re-rolling ONE side of a locked pair — unlike
// derivePair's negation start, a random start gives genuinely fresh partners.
export function randomStart(rng = Math.random) {
  return { L: rng(), C: rng() * 0.3, H: rng() * 360 };
}

export function derivePartner(fixedHex, start, { threshold = 3 } = {}) {
  const fixed = rgbToHex(hexToRgb(fixedHex));
  const fL = hexToOklch(fixed).L;
  const s = {
    L: Math.min(1, Math.max(0, start.L)),
    C: Math.max(0, start.C),
    H: ((start.H % 360) + 360) % 360,
  };
  const dirL = s.L >= fL ? 1 : -1;   // away from the fixed color's lightness
  const dirC = s.C < MID_C ? 1 : -1; // revert chroma toward MID_C
  let sign = 1, best = null;
  for (let i = 0; i <= MAX_ITER; i++) {
    const L = Math.min(1, Math.max(0, s.L + sign * dirL * i * STEP_L));
    const C = Math.max(0, s.C + sign * dirC * i * STEP_C);
    const hex = oklchToHex({ L, C, H: s.H });
    const contrast = wcagContrast(fixed, hex);
    if (!best || contrast > best.contrast) best = { hex, contrast };
    if (contrast >= threshold) return { hex, contrast, met: true, iterations: i };
    if (L === 0 || L === 1) sign = -sign;
  }
  return { hex: best.hex, contrast: best.contrast, met: false, iterations: MAX_ITER };
}

const HUE_NAMES = ['red', 'orange', 'yellow', 'lime', 'green', 'teal', 'cyan', 'blue', 'indigo', 'violet', 'fuchsia', 'pink'];
const hueName = H => HUE_NAMES[((Math.round(((H % 360) + 360) % 360 / 30)) % 12)];

// v5 secondaries (palx/hello-color lineage). Each secondary IS the primary
// with its hue rotated — same OKLCH lightness, same chroma (gamut-clamped) —
// so every secondary carries the primary's vividness and weight.
//
// History: v1-v4 derived 50-900 ladders per hue on a shared luminance
// lattice; the v3 min-gamut envelope made rows uniform but dragged every
// family down to the narrowest hue's chroma — muddy, dark secondaries
// (Hiromi 2026-07-19: "この2色のセカンダリーがこんなに暗い色なんか").
// The fade/shade scales of each secondary come from the same fadeScale /
// shadeScale used for the primary pair — one rule everywhere.
export function deriveSecondaries(primaryHex, seedHue = null) {
  const o = hexToOklch(rgbToHex(hexToRgb(primaryHex)));
  const H0 = o.C < 0.01 && seedHue != null ? seedHue : o.H;
  const seen = {};
  const out = [];
  for (let i = 1; i <= 11; i++) { // 30°-330°: the primary's own hue is not a secondary
    const hue = (H0 + 30 * i) % 360;
    let key = hueName(hue);
    key = seen[key] ? `${key}${++seen[key]}` : ((seen[key] = 1), key);
    out.push({ key, hue, hex: oklchToHex({ L: o.L, C: o.C, H: hue }) });
  }
  out.push({ key: 'gray', hue: H0, hex: oklchToHex({ L: o.L, C: o.C / 8, H: H0 }) });
  return out;
}

// v5 primary scales. The picked color IS the scale: it sits at step 100
// verbatim, then fades toward near-white / shades toward near-black in equal
// lightness steps along its own hue. (v4 poured the primary into the shared
// 50-900 luminance lattice, so the picked hex landed mid-row and neither end
// reached white/black — Hiromi: "プライマリーカラーは100の数字にならないと".)
export const SCALE_NAMES = ['100', '90', '80', '70', '60', '50', '40', '30', '20', '10'];
const FADE_END_L = 0.985, SHADE_END_L = 0.04;

function primaryScale(hex, endL) {
  const norm = rgbToHex(hexToRgb(hex));
  const o = hexToOklch(norm);
  return SCALE_NAMES.map((name, i) => {
    if (i === 0) return { name, hex: norm }; // 100 = the exact picked color
    const t = i / (SCALE_NAMES.length - 1);
    return { name, hex: oklchToHex({ L: o.L + (endL - o.L) * t, C: o.C * (1 - t), H: o.H }) };
  });
}

// endpoints clamp to the seed's own lightness so near-white seeds never fade
// DARKER and near-black seeds never shade LIGHTER (v6, Codex review #4)
export const fadeScale = hex =>
  primaryScale(hex, Math.max(hexToOklch(rgbToHex(hexToRgb(hex))).L, FADE_END_L)); // 100 -> near white
export const shadeScale = hex =>
  primaryScale(hex, Math.min(hexToOklch(rgbToHex(hexToRgb(hex))).L, SHADE_END_L)); // 100 -> near black

export function deriveDark(pair, { threshold = 3 } = {}) {
  const b = hexToOklch(pair.base);
  const base = oklchToHex({ L: Math.min(0.95, Math.max(0.12, 1 - b.L)), C: b.C * 0.85, H: b.H });
  const { text, contrast, met } = derivePair(base, { threshold });
  return { base, text, contrast, met };
}

const SEMANTIC_HUES = { error: 25, warning: 70, success: 145, info: 240 };
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

export function assignSemantic(secondaries, primaryHex) {
  const out = {};
  const hueFams = secondaries.filter(s => s.key !== 'gray');
  for (const [role, target] of Object.entries(SEMANTIC_HUES)) {
    const fam = hueFams.reduce((x, f) => (hueDist(f.hue, target) < hueDist(x.hue, target) ? f : x));
    const ramp = shadeScale(fam.hex); // 100 -> darker: first step readable on white wins
    const pick = ramp.find(s => wcagContrast(s.hex, '#ffffff') >= 4.5 && wcagContrast(s.hex, primaryHex) >= 3);
    out[role] = { family: fam.key, hex: (pick ?? ramp[4]).hex, met: !!pick };
  }
  return out;
}

// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear sRGB.
export const CVD_MATRICES = {
  protanopia:   [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
  tritanopia:   [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
};

export function simulateCvd(hex, type) {
  const m = CVD_MATRICES[type];
  if (!m) return hex;
  const [r, g, b] = hexToRgb(hex).map(lin);
  return rgbToHex([
    delin(m[0] * r + m[1] * g + m[2] * b),
    delin(m[3] * r + m[4] * g + m[5] * b),
    delin(m[6] * r + m[7] * g + m[8] * b),
  ]);
}

// buildExports: state -> {cssVars, tokensJson, tailwindTheme, ssotMarkdown}
// DDR command (## Register to DDR) uses the real design-decision-record.sh v1.1
// flags (verified via `--help`): add requires --decision --context --criteria
// --rejected-json --gate; --domain/--task-ref are optional. --rejected-json items
// need {option, why} keys (not {option, reason}).
export function buildExports(state) {
  const shq = s => String(s).replace(/'/g, "'\\''");
  const { pair, seedHue, threshold, secondaries, semantic, dark, picked = [], name = '', note = '' } = state;
  const lines = [`--seed-base: ${pair.base};`, `--seed-text: ${pair.text};`,
    `--seed-dark-base: ${dark.base};`, `--seed-dark-text: ${dark.text};`];
  picked.forEach((hex, i) => lines.push(`--seed-picked-${i + 1}: ${hex};`));
  // one rule everywhere: 100 = the color itself, fade-90..10 toward white,
  // shade-90..10 toward black — primaries and secondaries alike
  const colors = [['base', pair.base], ['text', pair.text], ...secondaries.map(s => [s.key, s.hex])];
  for (const [key, hex] of colors) {
    lines.push(`--seed-${key}-100: ${hex};`);
    fadeScale(hex).slice(1).forEach(s => lines.push(`--seed-${key}-fade-${s.name}: ${s.hex};`));
    shadeScale(hex).slice(1).forEach(s => lines.push(`--seed-${key}-shade-${s.name}: ${s.hex};`));
  }
  for (const [role, v] of Object.entries(semantic)) lines.push(`--seed-${role}: ${v.hex};`);
  const cssVars = `:root {\n  ${lines.join('\n  ')}\n}`;

  const scaleTokens = hex => ({
    100: { $type: 'color', $value: hex },
    fade: Object.fromEntries(fadeScale(hex).slice(1).map(s => [s.name, { $type: 'color', $value: s.hex }])),
    shade: Object.fromEntries(shadeScale(hex).slice(1).map(s => [s.name, { $type: 'color', $value: s.hex }])),
  });
  const tokens = {
    seed: { base: { $type: 'color', $value: pair.base }, text: { $type: 'color', $value: pair.text } },
    dark: { base: { $type: 'color', $value: dark.base }, text: { $type: 'color', $value: dark.text } },
    palette: Object.fromEntries(colors.map(([key, hex]) => [key, scaleTokens(hex)])),
    semantic: Object.fromEntries(Object.entries(semantic).map(([r, v]) => [r, { $type: 'color', $value: v.hex }])),
  };
  if (picked.length) tokens.picked = Object.fromEntries(picked.map((hex, i) => [String(i + 1), { $type: 'color', $value: hex }]));
  const tokensJson = JSON.stringify(tokens, null, 2);

  const tailwindTheme = `@theme {\n  ${lines.map(l => l.replace('--seed-', '--color-seed-')).join('\n  ')}\n}`;

  const ssotMarkdown = [
    '---', 'domain: work', 'type: insight', 'source: color-seed-tool', `confidence: 0.9`,
    `tags:\n  - color\n  - design-tokens`, '---', '',
    `# Color decision: ${name || pair.base}`, '',
    `- seed (base): \`${pair.base}\` / text: \`${pair.text}\` (WCAG ${pair.contrast?.toFixed?.(2) ?? ''}, threshold ${threshold})`,
    seedHue != null ? `- seedHue (achromatic): ${seedHue}` : null,
    `- dark pair: \`${dark.base}\` / \`${dark.text}\``,
    picked.length ? `- picked tokens: ${picked.map(h => `\`${h}\``).join(' ')}` : null, '',
    '## Why', '', note || '(add rationale)', '',
    '## Register to DDR (copy & run in Inif repo)', '', '```bash',
    `# domain: brand (brand color decisions) | switch to artifact for diagrams/slides`,
    `bash scripts/integrated/design-decision-record.sh add \\`,
    `  --decision '${shq(`color pair ${pair.base}/${pair.text} threshold=${threshold}`)}' \\`,
    `  --context '${shq(`seed color derived via color-seed tool from primary ${pair.base}. rationale: ${note}`)}' \\`,
    `  --criteria '${shq(`WCAG/APCA contrast pass at threshold ${threshold}; palette-wide hue consistency`)}' \\`,
    `  --rejected-json '[{"option":"(rejected roll)","why":"(fill)"}]' \\`,
    `  --gate conversation --domain brand --task-ref "#1303"`,
    '```', '',
  ].filter(l => l !== null).join('\n');

  return { cssVars, tokensJson, tailwindTheme, ssotMarkdown };
}
