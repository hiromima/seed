# Seed

A deterministic color exploration tool for the stage before hex codes exist.

One random seed; the pair, shades, harmonies, dark variant and semantic roles
are all derived functions — save the seed and everything else re-derives.

**Live**: open `index.html` in a browser. Fully self-contained (embedded Inter,
no network, no build step needed to run).

## What it does

- **Explore** — roll random background/text pairs in OKLCH, steer them with
  Lightness / Chroma / Hue sliders, judge them with WCAG contrast and APCA Lc
  side by side, at display and body sizes.
- **Save** — keep a pair as a chip. A chip is a seed: nothing else is stored.
- **Derive** — select a chip and get the full palette: both primaries verbatim
  at step 100 with fade (→ near-white) and shade (→ black) scales, eleven hue
  harmonies at the same lightness and chroma, a gray, semantic roles
  (error / warning / success / info) and a dark variant.
- **Export** — CSS custom properties, Design Tokens JSON, Tailwind `@theme`,
  or an SSOT markdown block.

Color vision deficiency preview (protanopia / deuteranopia / tritanopia) is
built in, as is an 8px baseline + 12-column grid overlay (`G`).

## Derivation rules

Everything is OKLCH. Secondaries are the primary with its hue rotated in 30°
steps — same lightness, same chroma, clamped to the sRGB gamut edge per hue.
Fade/shade scales interpolate lightness from the seed to fixed endpoints
(clamped so a near-white seed cannot fade darker), with chroma decaying to
zero. Step 100 is always the picked color, byte for byte.

## Development

```
node build.mjs        # bundles src/ into index.html / artifact.html
npx vitest run        # engine tests
```

`src/engine.mjs` is the pure color engine (no DOM). `src/ui.mjs` wires the
page. `src/styles.css` is a Swiss grid: 12 columns, 8px baseline, four
responsive bands, with glyph-ink (not line-box) alignment throughout.

## Credits

Designed & built by enhanced Inc. / Hiromi Maeo.

Derivation lineage inspired by Brent Jackson's
[colorable](https://colorable.jxnblk.com)
([repo](https://github.com/jxnblk/colorable)),
[hello-color](https://jxnblk.com/hello-color/)
([repo](https://github.com/jxnblk/hello-color)) and
[palx](https://palx.jxnblk.com)
([repo](https://github.com/jxnblk/palx)) — MIT.

APCA contrast by [Myndex](https://github.com/Myndex/apca-w3) — official
`apca-w3` code, vendored unmodified in `vendor/` under its own license
(see file headers). Inter typeface by Rasmus Andersson (SIL OFL 1.1),
embedded via `@fontsource/inter`.

## License

MIT for the original code in this repository — see `LICENSE`.
`vendor/` files keep their upstream licenses.
