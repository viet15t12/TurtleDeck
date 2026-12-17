// scripts/check-no-hex.mjs — Fail nếu component UI còn hard-code màu (hex, rgb/rgba, hsl).
// Màu chỉ được lấy từ biến CSS; định nghĩa màu nằm trong src/styles/themes/.
// Phạm vi hiện tại: UI React (src/ui). UI cũ (src/views, src/styles/*.css) sẽ dọn dần.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN = ['src/ui'];
const EXT = /\.(tsx?|css)$/;
const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (EXT.test(name)) yield p;
  }
}

const hits = [];
for (const base of SCAN) {
  for (const file of walk(join(root, base))) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (COLOR.test(line)) hits.push(`${relative(root, file)}:${i + 1}: ${line.trim()}`);
    });
  }
}

if (hits.length) {
  console.error(`✗ ${hits.length} chỗ hard-code màu trong component:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log('✓ Không có màu hard-code trong src/ui.');
