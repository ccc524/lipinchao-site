import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_DIR = path.resolve('dist');
const TARGET_EXTS = new Set(['.wasm', '.pack', '.js', '.css', '.html', '.svg', '.bin', '.json', '.xml']);
const MIN_BYTES = 1024;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

if (!fs.existsSync(DIST_DIR)) {
  console.log('[precompress] dist/ not found, skipping.');
  process.exit(0);
}

let totalRaw = 0;
let totalBr = 0;
let count = 0;

for (const file of walk(DIST_DIR)) {
  const ext = path.extname(file).toLowerCase();
  if (!TARGET_EXTS.has(ext)) continue;
  const raw = fs.readFileSync(file);
  if (raw.byteLength < MIN_BYTES) continue;

  const gz = zlib.gzipSync(raw, { level: 9 });
  // 对 5MB+ 的大型 wasm 使用 quality 6 兼顾高压缩率与秒级构建速度，其余使用最高级 11
  const brQuality = raw.byteLength > 2 * 1024 * 1024 ? 6 : 11;
  const br = zlib.brotliCompressSync(raw, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: brQuality },
  });

  if (gz.byteLength < raw.byteLength) fs.writeFileSync(`${file}.gz`, gz);
  if (br.byteLength < raw.byteLength) fs.writeFileSync(`${file}.br`, br);

  totalRaw += raw.byteLength;
  totalBr += Math.min(raw.byteLength, br.byteLength);
  count++;
}

console.log(
  `[precompress] Generated .gz & .br sidecars for ${count} assets: ${(totalRaw / 1048576).toFixed(2)} MB -> ${(totalBr / 1048576).toFixed(2)} MB Brotli`,
);
