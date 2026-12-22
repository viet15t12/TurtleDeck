// scripts/check-contrast.ts — Kiểm tra tương phản WCAG 2.1 của mọi theme. Fail (exit 1) nếu dưới ngưỡng.
// Chạy: npm run check:contrast
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES } from '../src/styles/themes/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Hai theme mặc định giữ nguyên giao diện cũ: miễn trừ quy tắc "màu trạng thái dùng làm chữ" và cận trên Soft.
const LEGACY = new Set(['light', 'dark']);
const THEME_FILES = ['base.css', 'focus.css', 'soft-light.css', 'soft-dark.css'];
const REQUIRED = [
  'bg', 'bg-sidebar', 'surface', 'border', 'text', 'text-muted',
  'accent', 'accent-fg', 'success', 'warning', 'danger',
] as const;

type Tokens = Record<string, string>;

export function parseThemes(css: string): Map<string, Tokens> {
  const out = new Map<string, Tokens>();
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.matchAll(blockRe)) {
    const ids = [...m[1].matchAll(/\[data-theme="([^"]+)"\]/g)].map((x) => x[1]);
    if (ids.length === 0) continue;
    const tokens: Tokens = {};
    for (const d of m[2].matchAll(/--([a-z-]+)\s*:\s*([^;]+);/g)) tokens[d[1]] = d[2].trim();
    for (const id of ids) out.set(id, { ...(out.get(id) ?? {}), ...tokens });
  }
  return out;
}

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

// Pha màu trong không gian sRGB khớp CSS color-mix(in srgb, var(--a) pct%, var(--b))
export function mixSrgb(hexA: string, pctA: number, hexB: string): string {
  const w = pctA / 100;
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return toHex(r1 * w + r2 * (1 - w), g1 * w + g2 * (1 - w), b1 * w + b2 * (1 - w));
}

interface MixSpec {
  tokenA: string;
  pctA: number;
  tokenB: string;
}

function parseColorMix(expr: string): MixSpec | null {
  const m = expr.match(
    /^color-mix\(\s*in\s+srgb\s*,\s*var\(--([a-z-]+)\)\s+(\d+(?:\.\d+)?)%\s*,\s*var\(--([a-z-]+)\)\s*\)$/i
  );
  if (!m) return null;
  return { tokenA: m[1], pctA: Number(m[2]), tokenB: m[3] };
}

function parseDerivedHlTokens(css: string): {
  defaultMap: Record<string, MixSpec>;
  perTheme: Map<string, Record<string, MixSpec>>;
} {
  const defaultMap: Record<string, MixSpec> = {};
  const perTheme = new Map<string, Record<string, MixSpec>>();
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.matchAll(blockRe)) {
    const sel = m[1];
    const body = m[2];
    const specs: Record<string, MixSpec> = {};
    for (const d of body.matchAll(/--(hl-(?:green|yellow|red)-(?:bg|fg))\s*:\s*([^;]+);/g)) {
      const parsed = parseColorMix(d[2].trim());
      if (parsed) specs[d[1]] = parsed;
    }
    if (Object.keys(specs).length === 0) continue;
    const ids = [...sel.matchAll(/\[data-theme="([^"]+)"\]/g)].map((x) => x[1]);
    if (ids.length === 0) {
      Object.assign(defaultMap, specs);
    } else {
      for (const id of ids) perTheme.set(id, { ...(perTheme.get(id) ?? {}), ...specs });
    }
  }
  return { defaultMap, perTheme };
}

const all = new Map<string, Tokens>();
for (const f of THEME_FILES) {
  const css = readFileSync(join(root, 'src/styles/themes', f), 'utf8');
  for (const [id, t] of parseThemes(css)) all.set(id, { ...(all.get(id) ?? {}), ...t });
}
const tokensCss = readFileSync(join(root, 'src/styles/themes/tokens.css'), 'utf8');
const hlParsed = parseDerivedHlTokens(tokensCss);

const failures: string[] = [];
const warnings: string[] = [];
const rows: string[] = [];

for (const id of all.keys()) {
  if (!THEMES.some((t) => t.id === id)) failures.push(`${id}: có trong CSS nhưng thiếu trong index.ts`);
}

for (const info of THEMES) {
  const t = all.get(info.id);
  if (!t) {
    failures.push(`${info.id}: thiếu định nghĩa CSS`);
    continue;
  }
  const missing = REQUIRED.filter((k) => !/^#[0-9A-Fa-f]{6}$/.test(t[k] ?? ''));
  if (missing.length) {
    failures.push(`${info.id}: thiếu/không phải hex 6 số: ${missing.join(', ')}`);
    continue;
  }

  const focus = info.group === 'focus';
  const minText = focus ? 12 : 7;
  const minMuted = focus ? 7 : 4.5;
  const minAccentFg = focus ? 7 : 4.5;

  const check = (label: string, fg: string, bg: string, min: number) => {
    const r = contrast(t[fg], t[bg]);
    if (r < min) failures.push(`${info.id} [${info.group}]: ${label} = ${r.toFixed(2)} < ${min}`);
    return r;
  };

  const r1 = check('--text/--bg', 'text', 'bg', minText);
  check('--text/--surface', 'text', 'surface', minText);
  check('--text-muted/--bg', 'text-muted', 'bg', minMuted);
  check('--accent-fg/--accent', 'accent-fg', 'accent', minAccentFg);
  for (const s of ['success', 'warning', 'danger']) {
    check(`--${s}/--bg (viền/icon)`, s, 'bg', 3);
    if (!LEGACY.has(info.id)) check(`--${s}/--surface (chữ)`, s, 'surface', 4.5);
  }

  // Kiểm tra tương phản 3 cặp highlight --hl-*-fg / --hl-*-bg (pha sRGB)
  const hlSpecs = { ...hlParsed.defaultMap, ...(hlParsed.perTheme.get(info.id) ?? {}) };
  const minHl = focus ? 7 : 4.5;
  for (const color of ['green', 'yellow', 'red'] as const) {
    const bgSpec = hlSpecs[`hl-${color}-bg`];
    const fgSpec = hlSpecs[`hl-${color}-fg`];
    if (!bgSpec || !fgSpec) {
      failures.push(`${info.id}: thiếu token --hl-${color}-bg hoặc --hl-${color}-fg trong tokens.css`);
      continue;
    }
    const bgHex = mixSrgb(t[bgSpec.tokenA], bgSpec.pctA, t[bgSpec.tokenB]);
    const fgHex = mixSrgb(t[fgSpec.tokenA], fgSpec.pctA, t[fgSpec.tokenB]);
    const ratio = contrast(fgHex, bgHex);
    if (ratio < minHl) {
      failures.push(`${info.id} [${info.group}]: --hl-${color}-fg/--hl-${color}-bg = ${ratio.toFixed(2)} < ${minHl}`);
    }
  }

  if (!focus && !LEGACY.has(info.id) && r1 > 12) warnings.push(`${info.id}: --text/--bg = ${r1.toFixed(2)} > 12 (Soft nên 7–12)`);
  rows.push(`${info.id.padEnd(16)} text/bg ${r1.toFixed(1).padStart(5)}  muted/bg ${contrast(t['text-muted'], t.bg).toFixed(1).padStart(5)}  fg/accent ${contrast(t['accent-fg'], t.accent).toFixed(1).padStart(5)}`);
}

console.log(rows.join('\n'));
for (const w of warnings) console.warn(`warn: ${w}`);
if (failures.length) {
  console.error(`\n${failures.length} lỗi tương phản:`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`\n✓ ${THEMES.length} theme đạt ngưỡng tương phản.`);
