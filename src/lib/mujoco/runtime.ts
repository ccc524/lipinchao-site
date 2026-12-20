import { withBase } from '../base';

export interface UnpackedEntry {
  path: string;
  data: Uint8Array;
}

export interface LoadedG1Assets {
  mj: any;
  entries: UnpackedEntry[];
  policyWeights: Float32Array;
}

let singletonPromise: Promise<LoadedG1Assets> | null = null;
const progressListeners = new Set<(pct: number, stage: string) => void>();
let lastPct = 0;
let lastStage = '准备初始化物理引擎...';

function emitProgress(pct: number, stage: string) {
  lastPct = Math.max(lastPct, Math.min(100, Math.round(pct)));
  lastStage = stage;
  progressListeners.forEach((fn) => fn(lastPct, lastStage));
}

async function fetchWithProgress(
  url: string,
  expectedBytes: number,
  onChunk: (loadedRatio: number) => void,
): Promise<Uint8Array> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`资源加载失败: ${url} (${resp.status})`);
  const total = Number(resp.headers.get('content-length')) || expectedBytes;

  if (!resp.body) {
    const ab = await resp.arrayBuffer();
    onChunk(1);
    return new Uint8Array(ab);
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      onChunk(Math.min(1, received / total));
    }
  }

  const out = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  onChunk(1);
  return out;
}

async function gunzipIfNeeded(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const ab = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(ab);
  }
  return bytes;
}

function unpackEntries(packBytes: Uint8Array): UnpackedEntry[] {
  const view = new DataView(packBytes.buffer, packBytes.byteOffset, packBytes.byteLength);
  const headerLen = view.getUint32(0, true);
  const metaJson = new TextDecoder().decode(packBytes.subarray(4, 4 + headerLen));
  const meta: Array<{ path: string; offset: number; length: number }> = JSON.parse(metaJson);
  const base = 4 + headerLen;
  return meta.map((m) => ({
    path: m.path,
    data: packBytes.subarray(base + m.offset, base + m.offset + m.length),
  }));
}

export function loadG1RuntimeAndAssets(
  onProgress?: (pct: number, stage: string) => void,
): Promise<LoadedG1Assets> {
  if (onProgress) {
    onProgress(lastPct, lastStage);
    progressListeners.add(onProgress);
  }

  if (!singletonPromise) {
    singletonPromise = (async () => {
      let wasmRatio = 0;
      let packRatio = 0;
      let polRatio = 0;
      const updateOverall = (label: string) => {
        // wasm ~5.9MB (62%), pack ~3.22MB (35%), policy ~0.12MB (3%)
        const pct = wasmRatio * 62 + packRatio * 33 + polRatio * 5;
        emitProgress(pct, label);
      };

      emitProgress(3, '正在并行加载 MuJoCo 4.1 WASM 与轻量化网格...');

      const nativeImport = new Function('u', 'return import(u)') as (url: string) => Promise<any>;
      const mjJsUrl = new URL(withBase('/vendor/mujoco.js'), window.location.origin).href;
      const mjWasmUrl = new URL(withBase('/vendor/mujoco.wasm'), window.location.origin).href;

      // 预取 WASM 以便精确统计字节进度并写入浏览器缓存
      const [wasmBytes, packRaw, policyRaw, mjMod] = await Promise.all([
        fetchWithProgress(mjWasmUrl, 5_915_142, (r) => {
          wasmRatio = r;
          updateOverall('正在加载 MuJoCo 4.1 物理引擎...');
        }),
        fetchWithProgress(withBase('/models/unitree_g1/g1_slim.pack'), 3_376_000, (r) => {
          packRatio = r;
          updateOverall('正在加载宇树 G1 轻量化网格...');
        }),
        fetchWithProgress(withBase('/models/unitree_g1/g1_policy.bin'), 124_600, (r) => {
          polRatio = r;
          updateOverall('正在加载 47 维 LSTM 强化学习步态权重...');
        }),
        nativeImport(mjJsUrl),
      ]);

      emitProgress(96, '正在初始化 WebAssembly 刚体求解器...');
      const mj = await mjMod.default({ wasmBinary: wasmBytes.buffer });

      emitProgress(98, '正在解压网格与构建虚拟文件系统...');
      const unpacked = await gunzipIfNeeded(packRaw);
      const entries = unpackEntries(unpacked);

      const alignedBuf = policyRaw.buffer.slice(
        policyRaw.byteOffset,
        policyRaw.byteOffset + policyRaw.byteLength,
      );
      const policyWeights = new Float32Array(alignedBuf);

      emitProgress(100, '物理引擎就绪');
      return { mj, entries, policyWeights };
    })().catch((err) => {
      singletonPromise = null;
      throw err;
    });
  }

  return singletonPromise.finally(() => {
    if (onProgress) progressListeners.delete(onProgress);
  });
}
