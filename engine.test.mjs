// tools/color-seed/engine.test.mjs
import { describe, it, expect } from 'vitest';
import { hexToRgb, rgbToHex, ALGO_VERSION, hexToOklch, oklchToHex, clampToGamut, inGamut, oklchToRgbUnclamped, wcagLuminance, wcagContrast, wcagLevel, negate, apcaLc, derivePair, derivePartner, randomStart, fadeScale, shadeScale, SCALE_NAMES, randomSeed, seedHueOf, deriveSecondaries, deriveDark, assignSemantic, simulateCvd, CVD_MATRICES, buildExports } from './src/engine.mjs';

describe('hex/rgb', () => {
  it('parses 6-digit and 3-digit hex, with/without #', () => {
    expect(hexToRgb('#ff0080')).toEqual([255, 0, 128]);
    expect(hexToRgb('ff0080')).toEqual([255, 0, 128]);
    expect(hexToRgb('#f08')).toEqual([255, 0, 136]);
    expect(hexToRgb('nope')).toBeNull();
    expect(hexToRgb('#ff00')).toBeNull();
  });
  it('formats and clamps rgb', () => {
    expect(rgbToHex([255, 0, 128])).toBe('#ff0080');
    expect(rgbToHex([300, -5, 12.4])).toBe('#ff000c');
  });
  it('exposes ALGO_VERSION', () => expect(ALGO_VERSION).toBe(6));

  it('v6: white never fades darker, black never shades lighter', () => {
    for (const s of fadeScale('#ffffff')) expect(hexToOklch(s.hex).L).toBeGreaterThanOrEqual(0.98);
    for (const s of shadeScale('#000000')) expect(hexToOklch(s.hex).L).toBeLessThanOrEqual(0.05);
  });

  it('v6: secondaries keep the seed chroma up to the sRGB gamut edge', () => {
    const seed = hexToOklch('#439c08');
    for (const sec of deriveSecondaries('#439c08')) {
      if (sec.key === 'gray') continue;
      const o = hexToOklch(sec.hex);
      const expected = clampToGamut({ L: seed.L, C: seed.C, H: sec.hue });
      expect(Math.abs(o.C - expected.C)).toBeLessThan(0.01); // not washed out
    }
  });
});

describe('oklch', () => {
  it('matches CSS Color 4 reference values', () => {
    const white = hexToOklch('#ffffff');
    expect(white.L).toBeCloseTo(1, 2); expect(white.C).toBeCloseTo(0, 2);
    const red = hexToOklch('#ff0000');
    expect(red.L).toBeCloseTo(0.62796, 2);
    expect(red.C).toBeCloseTo(0.25768, 2);
    expect(Math.abs(red.H - 29.234)).toBeLessThan(0.5);
    const blue = hexToOklch('#0000ff');
    expect(blue.L).toBeCloseTo(0.45201, 2);
    expect(Math.abs(blue.H - 264.052)).toBeLessThan(0.5);
  });
  it('roundtrips hex -> oklch -> hex', () => {
    for (const hex of ['#ff0000', '#00ff00', '#123456', '#fafafa', '#808080'])
      expect(oklchToHex(hexToOklch(hex))).toBe(hex);
  });
  it('clamps out-of-gamut chroma to a valid color', () => {
    const c = clampToGamut({ L: 0.6, C: 0.4, H: 145 });
    expect(inGamut(oklchToRgbUnclamped(c))).toBe(true);
    expect(c.C).toBeLessThan(0.4);
  });
});

describe('wcag', () => {
  it('known pairs', () => {
    expect(wcagContrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(wcagContrast('#767676', '#ffffff')).toBeCloseTo(4.54, 1);
    expect(wcagContrast('#ffffff', '#767676')).toBeCloseTo(4.54, 1);
  });
  it('levels', () => {
    expect(wcagLevel(7.2)).toBe('AAA');
    expect(wcagLevel(4.6)).toBe('AA');
    expect(wcagLevel(3.4)).toBe('AA Large');
    expect(wcagLevel(2.9)).toBe('Fail');
  });
  it('negate', () => {
    expect(negate('#000000')).toBe('#ffffff');
    expect(negate('#002427')).toBe('#ffdbd8');
  });
});

describe('apca (official wrapper)', () => {
  it('dark-on-light is positive, light-on-dark is negative', () => {
    expect(apcaLc('#000000', '#ffffff')).toBeGreaterThan(100);
    expect(apcaLc('#ffffff', '#000000')).toBeLessThan(-100);
  });
  it('low contrast pair yields small |Lc|', () => {
    expect(Math.abs(apcaLc('#777777', '#888888'))).toBeLessThan(15);
  });
});

function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

describe('derivePair', () => {
  it('always terminates; met=true implies contrast >= threshold (100 random seeds x 3 thresholds)', () => {
    const rng = lcg(42);
    for (let i = 0; i < 100; i++) {
      const seed = randomSeed(rng);
      for (const threshold of [3, 4.5, 7]) {
        const r = derivePair(seed, { threshold });
        expect(r.iterations).toBeLessThanOrEqual(64);
        if (r.met) expect(r.contrast).toBeGreaterThanOrEqual(threshold);
        expect(wcagContrast(r.base, r.text)).toBeCloseTo(r.contrast, 5);
      }
    }
  });
  it('is deterministic for a fixed seed color', () => {
    expect(derivePair('#002427')).toEqual(derivePair('#002427'));
  });
  it('keeps the hue family of the negation (hello-color loose compat, #0fc -> red-ish text)', async () => {
    const { text } = derivePair('#00ffcc');
    const { H } = (await import('./src/engine.mjs')).hexToOklch(text);
    expect(H > 300 || H < 80).toBe(true);
  });
  it('mid-gray seed at AAA reports met:false honestly', () => {
    const r = derivePair('#777777', { threshold: 7 });
    expect(r.met).toBe(false);
    expect(r.contrast).toBeGreaterThan(1);
  });
  it('seedHueOf: chromatic returns own hue, achromatic draws from rng and is stable per draw', () => {
    expect(seedHueOf('#ff0000', lcg(1))).toBeCloseTo(29.23, 1);
    const h = seedHueOf('#808080', lcg(7));
    expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThan(360);
    expect(seedHueOf('#808080', lcg(7))).toBe(h);
  });
});

describe('derivePair hueOffset (locked-base re-roll exploration)', () => {
  it('hueOffset=0 reproduces the no-option call exactly (backward-compatible determinism)', () => {
    expect(derivePair('#2f7bff', { hueOffset: 0 })).toEqual(derivePair('#2f7bff'));
  });
  it('a non-zero hueOffset changes the derived text and still satisfies met=>contrast>=threshold', () => {
    const a = derivePair('#2f7bff', { hueOffset: 0 });
    const b = derivePair('#2f7bff', { hueOffset: 120 });
    expect(b.text).not.toBe(a.text);
    if (b.met) expect(b.contrast).toBeGreaterThanOrEqual(3);
  });
  it('is deterministic for a repeated hueOffset', () => {
    expect(derivePair('#2f7bff', { hueOffset: 120 })).toEqual(derivePair('#2f7bff', { hueOffset: 120 }));
  });
});

describe('derivePartner (locked-side re-roll)', () => {
  it('meets threshold when met=true, over 100 seeded random (fixed, start) cases', () => {
    const rng = lcg(7);
    for (let i = 0; i < 100; i++) {
      const fixed = randomSeed(rng);
      const r = derivePartner(fixed, randomStart(rng), { threshold: 3 });
      expect(r.iterations).toBeLessThanOrEqual(64);
      if (r.met) expect(r.contrast).toBeGreaterThanOrEqual(3);
      expect(wcagContrast(fixed, r.hex)).toBeCloseTo(r.contrast, 5);
    }
  });
  it('is deterministic for the same start', () => {
    const start = { L: 0.7, C: 0.1, H: 200 };
    expect(derivePartner('#002427', start)).toEqual(derivePartner('#002427', start));
  });
  it('different random starts produce varied partners for the SAME locked base', () => {
    const rng = lcg(99);
    const partners = new Set(Array.from({ length: 20 }, () => derivePartner('#002427', randomStart(rng), { threshold: 3 }).hex));
    // the old negation-based re-roll collapsed to near-identical texts; a
    // random start must yield real variety (allow a few collisions)
    expect(partners.size).toBeGreaterThanOrEqual(15);
  });
});

describe('deriveSecondaries', () => {
  it('11 hue rotations (30°..330°) + gray, keys unique, primary hue excluded', () => {
    const s = deriveSecondaries('#2f7bff');
    expect(s).toHaveLength(12);
    expect(s[11].key).toBe('gray');
    expect(new Set(s.map(x => x.key)).size).toBe(12);
    const H0 = hexToOklch('#2f7bff').H;
    s.slice(0, 11).forEach((x, i) => {
      const want = (H0 + 30 * (i + 1)) % 360;
      const d = Math.abs(x.hue - want) % 360;
      expect(Math.min(d, 360 - d)).toBeLessThan(1e-6);
    });
  });
  it('every secondary keeps the primary lightness (same L, hue rotated — v5)', () => {
    // v3 envelope crushed chroma to the narrowest hue = muddy dark
    // secondaries. v5: same OKLCH L as the primary; chroma only ever
    // reduced by the gamut clamp, never by another hue's limits.
    for (const hex of ['#cfbb00', '#2f7bff', '#ab155e']) {
      const L0 = hexToOklch(hex).L, C0 = hexToOklch(hex).C;
      for (const sec of deriveSecondaries(hex)) {
        const o = hexToOklch(sec.hex);
        expect(Math.abs(o.L - L0)).toBeLessThan(0.02);
        expect(o.C).toBeLessThanOrEqual(C0 + 0.005); // clamp reduces, never adds
      }
    }
  });
  it('v5 primary scales: 100 = the EXACT picked hex on both fade and shade', () => {
    for (const hex of ['#ab155e', '#065323', '#afdfca', '#cfbb00']) {
      const fade = fadeScale(hex), shade = shadeScale(hex);
      expect(fade).toHaveLength(10);
      expect(shade).toHaveLength(10);
      expect(fade[0]).toEqual({ name: '100', hex });   // verbatim primary at 100
      expect(shade[0]).toEqual({ name: '100', hex });
      expect(fade.map(s => s.name)).toEqual(SCALE_NAMES);
      expect(wcagLuminance(fade[9].hex)).toBeGreaterThan(0.9); // fade end near white
      expect(wcagLuminance(shade[9].hex)).toBeLessThan(0.1);   // shade end near black
      // lightness strictly moves toward each end (both scales monotone)
      for (let i = 1; i < 10; i++) {
        expect(hexToOklch(fade[i].hex).L).toBeGreaterThan(hexToOklch(fade[i - 1].hex).L - 1e-6);
        expect(hexToOklch(shade[i].hex).L).toBeLessThan(hexToOklch(shade[i - 1].hex).L + 1e-6);
      }
      // hue held along both scales while chroma remains visible
      const H0 = hexToOklch(hex).H;
      for (const s of [...fade, ...shade]) {
        const o = hexToOklch(s.hex);
        if (o.C > 0.02) { const d = Math.abs(o.H - H0) % 360; expect(Math.min(d, 360 - d)).toBeLessThan(8); }
      }
    }
  });
  it('achromatic primary uses provided seedHue deterministically', () => {
    const a = deriveSecondaries('#808080', 200), b = deriveSecondaries('#808080', 200);
    expect(a).toEqual(b);
    expect(a[0].hue).toBeCloseTo(230, 5); // first rotation = seedHue + 30
  });
});

describe('deriveDark', () => {
  it('flips lightness (floor 0.12 / ceil 0.95), keeps hue, reduces chroma', () => {
    const light = derivePair('#e8f0e4');
    const dark = deriveDark(light);
    const lb = hexToOklch(light.base), db = hexToOklch(dark.base);
    expect(db.L).toBeCloseTo(Math.min(0.95, Math.max(0.12, 1 - lb.L)), 1);
    expect(Math.abs(db.H - lb.H) < 5 || Math.abs(db.H - lb.H) > 355 || db.C < 0.02).toBe(true);
    if (dark.met) expect(wcagContrast(dark.base, dark.text)).toBeGreaterThanOrEqual(3);
  });
});

describe('assignSemantic', () => {
  it('assigns 4 roles; met=true shades pass 4.5 on white and 3 on primary', () => {
    const primary = '#2f7bff';
    const s = assignSemantic(deriveSecondaries(primary), primary);
    for (const role of ['error', 'warning', 'success', 'info']) {
      expect(s[role].hex).toMatch(/^#[0-9a-f]{6}$/);
      if (s[role].met) {
        expect(wcagContrast(s[role].hex, '#ffffff')).toBeGreaterThanOrEqual(4.5);
        expect(wcagContrast(s[role].hex, primary)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('cvd', () => {
  it('has 3 matrices of 9 coefficients', () => {
    for (const t of ['protanopia', 'deuteranopia', 'tritanopia']) expect(CVD_MATRICES[t]).toHaveLength(9);
  });
  it('red and green converge under deuteranopia (hue distance shrinks)', async () => {
    const { hexToOklch } = await import('./src/engine.mjs');
    const dist = (a, b) => { const d = Math.abs(hexToOklch(a).H - hexToOklch(b).H) % 360; return d > 180 ? 360 - d : d; };
    expect(dist(simulateCvd('#cc0000', 'deuteranopia'), simulateCvd('#008800', 'deuteranopia')))
      .toBeLessThan(dist('#cc0000', '#008800'));
  });
  it('is stable for neutral colors', () => {
    expect(simulateCvd('#ffffff', 'protanopia')).toBe('#ffffff');
  });
});

describe('exports', () => {
  function makeState() {
    const pair = derivePair('#2f7bff');
    const secondaries = deriveSecondaries(pair.base, null);
    return { pair, seedHue: null, threshold: 3, secondaries,
      semantic: assignSemantic(secondaries, pair.base), dark: deriveDark(pair),
      name: 'Test', note: 'why note' };
  }

  it('cssVars: every color exports 100 + fade-90..10 + shade-90..10', () => {
    const { cssVars } = buildExports(makeState());
    expect(cssVars).toContain('--seed-base: #2f7bff');
    expect(cssVars).toContain('--seed-base-100: #2f7bff');
    expect(cssVars).toContain('--seed-base-fade-90: ');
    expect(cssVars).toContain('--seed-base-shade-10: ');
    expect(cssVars).toContain('--seed-gray-100: ');
    expect(cssVars).not.toMatch(/--seed-[a-z0-9]+-(50|200|900): /); // 50-900 lattice naming is gone (v5)
    // 14 colors x 19 steps + pair/dark/semantic lines
    expect((cssVars.match(/--seed-/g) || []).length).toBeGreaterThan(250);
  });
  it('tokensJson is valid W3C-style JSON with $value', () => {
    const t = JSON.parse(buildExports(makeState()).tokensJson);
    expect(t.seed.base.$value).toBe('#2f7bff');
    expect(t.seed.base.$type).toBe('color');
    expect(Object.keys(t.palette)).toHaveLength(14); // base + text + 11 hues + gray
  });
  it('tailwindTheme is an @theme block', () => {
    expect(buildExports(makeState()).tailwindTheme).toMatch(/^@theme \{/);
  });
  it('ssotMarkdown carries seed, why, and a DDR command line', () => {
    const md = buildExports(makeState()).ssotMarkdown;
    expect(md).toContain('#2f7bff');
    expect(md).toContain('why note');
    expect(md).toContain('design-decision-record.sh');
  });
  it('picked tokens flow into cssVars, tokensJson and ssotMarkdown when present', () => {
    const state = { ...makeState(), picked: ['#112233', '#445566'] };
    const out = buildExports(state);
    expect(out.cssVars).toContain('--seed-picked-1: #112233;');
    expect(JSON.parse(out.tokensJson).picked['2'].$value).toBe('#445566');
    expect(out.ssotMarkdown).toContain('picked tokens');
    // absent → no picked keys (backward compatible)
    const none = buildExports(makeState());
    expect(none.cssVars).not.toContain('--seed-picked');
    expect(JSON.parse(none.tokensJson).picked).toBeUndefined();
  });
  it('ssotMarkdown shell-quotes user strings (name, note) to prevent injection', () => {
    const state = makeState();
    state.note = `it's "tricky" $HOME`;
    const md = buildExports(state).ssotMarkdown;
    expect(md).toContain('design-decision-record.sh');
    expect(md).toContain('--domain brand');
    expect(md).toContain("it'\\''s");
  });
});
