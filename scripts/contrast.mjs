/**
 * WCAG 2.x contrast check of the design tokens in src/index.css, for the dark theme (default),
 * the sunlight theme and the Fly HUD. `npm run contrast` prints the table; the unit test
 * tests/unit/contrast.test.ts fails the build when a pair drops below its minimum.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Run from the repository root (npm scripts, Vitest).
const CSS = resolve(process.cwd(), 'src/index.css');
const isMain = () => {
  try {
    return !!process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
  } catch {
    return false;
  }
};

function block(css, startPattern) {
  const i = css.search(startPattern);
  if (i < 0) throw new Error(`no block ${startPattern}`);
  let depth = 0;
  for (let j = css.indexOf('{', i); j < css.length; j++) {
    if (css[j] === '{') depth++;
    else if (css[j] === '}' && --depth === 0) return css.slice(i, j);
  }
  throw new Error('unbalanced');
}

function vars(text) {
  const out = {};
  for (const m of text.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  return out;
}

/** Token maps per theme (light overrides dark). */
export function themes(css = readFileSync(CSS, 'utf8')) {
  const dark = vars(block(css, /@theme static \{/));
  const light = { ...dark, ...vars(block(css, /:root\[data-theme='light'\] \{/)) };
  return { dark, light };
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => lin(x / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const TEXT = 4.5;
const UI = 3;
/** [foreground, background, minimum] — token names, or literal #hex. */
export const PAIRS = [
  ...['bg', 'surface', 'raised', 'raised-2'].flatMap((bg) => [
    ['text', bg, TEXT],
    ['muted', bg, TEXT],
  ]),
  ['subtle', 'bg', TEXT],
  ['subtle', 'surface', TEXT],
  ['subtle', 'raised', TEXT],
  ['on-primary', 'primary', TEXT],
  ['on-primary', 'primary-hover', TEXT],
  ['primary', 'surface', UI],
  ['accent-text', 'surface', TEXT],
  ['accent-text', 'raised', TEXT],
  ['on-accent', 'accent', TEXT],
  ['on-accent', 'accent-hover', TEXT],
  ...['success', 'caution', 'danger', 'info', 'route'].flatMap((c) => [
    [c, 'surface', TEXT],
    [c, 'raised', TEXT],
  ]),
  ...['danger-bg', 'caution-bg', 'info-bg', 'success-bg', 'route-bg'].map((bg) => [
    'text',
    bg,
    TEXT,
  ]),
  ['danger', 'danger-bg', UI],
  ['caution', 'caution-bg', UI],
  ['info', 'info-bg', UI],
  ['success', 'success-bg', UI],
  ['#ffffff', 'danger-strong', TEXT],
  ['focus', 'bg', UI],
  ['focus', 'surface', UI],
  ['focus', 'raised', UI],
  ['border-strong', 'surface', UI],
  ['accent', 'surface', UI],
  ['accent', 'raised', UI],
];
/** The HUD never changes theme. */
export const HUD_PAIRS = [
  ['hud-text', 'hud-bg', 7],
  ['hud-text', 'hud-panel', 7],
  ['hud-muted', 'hud-bg', 7],
  ['hud-muted', 'hud-panel', TEXT],
  ['hud-warn', 'hud-bg', 7],
  ['#000000', 'hud-ok', 7],
  ['#000000', 'hud-warn', 7],
  ['#ffffff', 'hud-bad', TEXT],
  ['#ffffff', 'hud-demo', TEXT],
  ['hud-text', 'hud-warn-bg', 7],
  ['hud-muted', 'hud-warn-bg', TEXT],
  ['hud-warn', 'hud-warn-bg', TEXT],
  ['hud-ok', 'hud-bg', 7],
  ['hud-line', 'hud-bg', UI],
];

export function check() {
  const { dark, light } = themes();
  const rows = [];
  const color = (t, k) => (k.startsWith('#') ? k : t[k]);
  for (const [name, t, pairs] of [
    ['dark', dark, PAIRS],
    ['light', light, PAIRS],
    ['hud', dark, HUD_PAIRS],
  ]) {
    for (const [fg, bg, min] of pairs) {
      const a = color(t, fg);
      const b = color(t, bg);
      if (!a || !b) throw new Error(`unknown token ${!a ? fg : bg}`);
      const ratio = contrast(a, b);
      rows.push({
        theme: name,
        fg,
        bg,
        ratio: Math.round(ratio * 100) / 100,
        min,
        ok: ratio >= min,
      });
    }
  }
  return rows;
}

if (isMain()) {
  const rows = check();
  for (const r of rows)
    console.log(
      `${r.ok ? 'ok  ' : 'FAIL'} ${r.theme.padEnd(5)} ${r.fg.padEnd(14)} on ${r.bg.padEnd(14)} ${r.ratio.toFixed(2).padStart(5)} (min ${r.min})`,
    );
  const bad = rows.filter((r) => !r.ok);
  console.log(`\n${rows.length - bad.length}/${rows.length} pairs pass.`);
  process.exit(bad.length ? 1 : 0);
}
