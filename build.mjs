// tools/color-seed/build.mjs — Usage: node tools/color-seed/build.mjs
//
// Bundles src/ui.mjs (+ engine/snap and the official apca-w3/colorparsley npm
// packages, unmodified and unminified — bundler resolution is the packaging
// path the APCA license encourages via `npm i apca-w3`) into ONE inline
// classic <script>. No import maps, no data: URI modules: the claude.ai
// Artifact CSP blocks `script-src data:`, which silently killed all JS in the
// previous import-map build. Inter (OFL, @fontsource/inter) is embedded as
// woff2 data URIs — font data: URIs are allowed by the Artifact CSP.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const read = p => readFileSync(join(root, p), 'utf8');

const bundle = await build({
  entryPoints: [join(root, 'src/ui.mjs')],
  bundle: true,
  format: 'iife',
  minify: false, // keep vendored APCA source textually intact inside the bundle
  write: false,
  alias: {
    'seed-engine': join(root, 'src/engine.mjs'),
    'seed-snap': join(root, 'src/snap.mjs'),
  },
});
// inert unless the bundle ever contains a closing script tag in a string
const js = bundle.outputFiles[0].text.replaceAll('</script>', '<\\/script>');

const fontUri = f =>
  `data:font/woff2;base64,${readFileSync(join(root, '../../node_modules/@fontsource/inter/files/' + f)).toString('base64')}`;
const fontCss = [200, 300, 400, 700]
  .map(w => `@font-face{font-family:'Inter';font-style:normal;font-weight:${w};font-display:swap;src:url(${fontUri(`inter-latin-${w}-normal.woff2`)}) format('woff2');}`)
  .join('\n');

let notice = '';
try { notice = readFileSync(join(root, '../../node_modules/apca-w3/LICENSE.md'), 'utf8'); }
catch { throw new Error('apca-w3 LICENSE.md not found — run pnpm install first (NOTICE is mandatory)'); }

const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const html = read('src/template.html')
  .replace('<!-- @NOTICE -->', () => `<!--\nAPCA (apca-w3) NOTICE excerpt — full text in the About dialog:\n${notice.slice(0, 4000)}\n-->`)
  .replace('<!-- @CSS -->', () => `<style>\n${fontCss}\n${read('src/styles.css')}\n</style>`)
  .replace('<!-- @IMPORTMAP -->', () => '')
  .replace('<!-- @MAIN -->', () => `<script>\n${js}\n</script>`)
  .replace('<!-- NOTICE injected by build -->', () => esc(notice));

writeFileSync(join(root, 'artifact.html'), html);
writeFileSync(join(root, 'index.html'), `<!DOCTYPE html>\n<html lang="en">\n${html}\n</html>`);
console.log('built: index.html + artifact.html (inline bundle, no import maps)');
