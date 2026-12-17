import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('public/theme-init.js khớp danh sách theme trong index.ts', async () => {
  const { THEMES } = await import('../src/styles/themes/index.ts');
  const src = fs.readFileSync(path.join(root, 'public/theme-init.js'), 'utf8');
  const list = (name) => [...src.match(new RegExp(`var ${name} = \\[(.*?)\\]`))[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(list('DARK').sort(), THEMES.filter((t) => t.kind === 'dark').map((t) => t.id).sort());
  assert.deepEqual(list('LIGHT').sort(), THEMES.filter((t) => t.kind === 'light').map((t) => t.id).sort());
});

test('có đủ 16 theme, id duy nhất, color-scheme khớp kind', async () => {
  const { THEMES } = await import('../src/styles/themes/index.ts');
  assert.equal(THEMES.length, 16);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, 16);
  const css = ['base', 'focus', 'soft-light', 'soft-dark']
    .map((f) => fs.readFileSync(path.join(root, `src/styles/themes/${f}.css`), 'utf8'))
    .join('\n');
  for (const t of THEMES) {
    const m = css.match(new RegExp(`\\[data-theme="${t.id}"\\]\\s*\\{[^}]*color-scheme:\\s*(\\w+)`));
    assert.ok(m, `${t.id} thiếu color-scheme`);
    assert.equal(m[1], t.kind, `${t.id} color-scheme phải là ${t.kind}`);
  }
});

test('stepTheme đi vòng tròn', async () => {
  const { THEMES, stepTheme } = await import('../src/styles/themes/index.ts');
  assert.equal(stepTheme(THEMES[THEMES.length - 1].id, 1), THEMES[0].id);
  assert.equal(stepTheme(THEMES[0].id, -1), THEMES[THEMES.length - 1].id);
});
