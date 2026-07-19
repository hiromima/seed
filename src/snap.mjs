// tools/color-seed/src/snap.mjs — RETIRED (kept as a no-op export).
// The original auto-snap measured every .cap/.kicker/.body/.masthead baseline
// and applied transform:translateY(±4px) on render/resize/fonts.ready. It
// silently COMPOSED with the deterministic ink-nudge system (translate) that
// replaced it, re-seating elements after every render — the root cause of the
// "fixed it, it came back" drifts and the footer caps sitting off by exactly
// a snap quantum (Hiromi #108, 2026-07-19). Baselines are now placed by the
// static nudges in styles.css; nothing may re-transform them at runtime.
export function snapGrid() {}
