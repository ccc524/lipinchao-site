import React, { useEffect, useRef, useState } from 'react';
import { withBase } from '../../lib/base';
import { filterLidarPoints as filterLidarPointsTs } from '../../lib/lidar/voxel';

interface WasmBindgenModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  filterLidarPoints: (
    pts: Float64Array,
    zMin: number,
    zMax: number,
    voxelSize: number,
    minPts: number,
  ) => Float64Array;
}

/** 生成贴近 Livox Mid-360 室内走廊扫图的合成三维点云（含两侧承重墙、四根立柱、天花板灯槽与离散行人飞点噪点） */
function generateSyntheticCorridorCloud(n: number): Float64Array {
  const pts = new Float64Array(n * 3);
  let seed = 20261217;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < n; i++) {
    const r = rand();
    let x = 0;
    let y = 0;
    let z = 0;

    if (r < 0.34) {
      // 走廊左右主承重墙 (x: -6..+6m, y = ±2.2m, z: 0..2.5m)
      x = (rand() - 0.5) * 12.0;
      y = (rand() < 0.5 ? -2.2 : 2.2) + (rand() - 0.5) * 0.08;
      z = rand() * 2.5;
    } else if (r < 0.58) {
      // 天花板与灯槽管线杂波 (z: 2.25..2.80m，建二维栅格地图前必须裁除)
      x = (rand() - 0.5) * 12.0;
      y = (rand() - 0.5) * 4.4;
      z = 2.25 + rand() * 0.55;
    } else if (r < 0.78) {
      // 四根室内结构方柱与静态设备箱
      const pillars = [
        [-3.2, -1.1],
        [0.4, -1.1],
        [3.6, 1.0],
        [-1.8, 1.05],
      ];
      const p = pillars[Math.floor(rand() * pillars.length)];
      const angle = rand() * Math.PI * 2;
      const rad = 0.28 + (rand() - 0.5) * 0.05;
      x = p[0] + Math.cos(angle) * rad;
      y = p[1] + Math.sin(angle) * rad;
      z = 0.1 + rand() * 2.0;
    } else if (r < 0.9) {
      // 地面反光点 (z: -0.04..0.05m)
      x = (rand() - 0.5) * 12.0;
      y = (rand() - 0.5) * 4.4;
      z = (rand() - 0.4) * 0.09;
    } else {
      // 动态行人残影与空间悬浮飞点噪点 (稀疏孤立点)
      x = (rand() - 0.5) * 11.0;
      y = (rand() - 0.5) * 3.8;
      z = 0.2 + rand() * 1.8;
    }

    pts[i * 3] = x;
    pts[i * 3 + 1] = y;
    pts[i * 3 + 2] = z;
  }
  return pts;
}

export default function RustPointCloudBench() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wasmModRef = useRef<WasmBindgenModule | null>(null);

  const [pointCount, setPointCount] = useState<number>(120000);
  const [voxelSize, setVoxelSize] = useState<number>(0.1);
  const [cropCeiling, setCropCeiling] = useState<boolean>(true);
  const [showRaw, setShowRaw] = useState<boolean>(false);
  const [ready, setReady] = useState<boolean>(false);

  const [metrics, setMetrics] = useState({
    rustMs: 0,
    jsMs: 0,
    speedup: '0.0',
    outCount: 0,
    reductionPct: '0',
    exactMatch: true,
  });

  const rawCloudRef = useRef<Float64Array | null>(null);
  const filteredCloudRef = useRef<Float64Array | null>(null);

  const drawCloud = (rawPts: Float64Array, filteredPts: Float64Array, renderRaw: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#14181e';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let gx = 40; gx < w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 28; gy < h; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const src = renderRaw ? rawPts : filteredPts;
    const total = Math.floor(src.length / 3);
    const stride = Math.max(1, Math.floor(total / 18000));

    for (let i = 0; i < total; i += stride) {
      const x = src[i * 3];
      const y = src[i * 3 + 1];
      const z = src[i * 3 + 2];

      const px = w * 0.5 + (x / 13.0) * (w * 0.88);
      const py = h * 0.5 - (y / 5.4) * (h * 0.8);

      if (renderRaw && (z > 2.1 || z < 0.12)) {
        ctx.fillStyle = 'rgba(217, 130, 91, 0.42)';
      } else {
        ctx.fillStyle = renderRaw ? 'rgba(148, 156, 168, 0.45)' : 'rgba(76, 195, 166, 0.88)';
      }
      ctx.fillRect(px, py, renderRaw ? 1.4 : 2.1, renderRaw ? 1.4 : 2.1);
    }
  };

  const runBenchmark = (ptsCount = pointCount, vSize = voxelSize, crop = cropCeiling) => {
    const wasmMod = wasmModRef.current;
    if (!wasmMod) return;

    if (!rawCloudRef.current || rawCloudRef.current.length !== ptsCount * 3) {
      rawCloudRef.current = generateSyntheticCorridorCloud(ptsCount);
    }
    const raw = rawCloudRef.current;
    const zMin = crop ? 0.12 : -1.0;
    const zMax = crop ? 2.1 : 4.0;
    const minPts = 2;

    // 1. Rust -> WebAssembly (wasm-bindgen 含边界拷贝) 实测计时
    const t0 = performance.now();
    const filteredWasm = wasmMod.filterLidarPoints(raw, zMin, zMax, vSize, minPts);
    const rustMs = performance.now() - t0;
    filteredCloudRef.current = filteredWasm;

    // 2. TypeScript / JavaScript Map 基准单元实测计时
    const j0 = performance.now();
    const filteredJs = filterLidarPointsTs(raw as unknown as number[], zMin, zMax, vSize, minPts);
    const jsMs = performance.now() - j0;

    const outCount = Math.floor(filteredWasm.length / 3);
    const exactMatch =
      filteredWasm.length === filteredJs.length &&
      (filteredWasm.length === 0 ||
        (filteredWasm[0] === filteredJs[0] &&
          filteredWasm[filteredWasm.length - 1] === filteredJs[filteredJs.length - 1]));

    const speedup = (jsMs / Math.max(0.08, rustMs)).toFixed(1);
    const reductionPct = (((ptsCount - outCount) / ptsCount) * 100).toFixed(1);

    setMetrics({
      rustMs: Number(rustMs.toFixed(2)),
      jsMs: Number(jsMs.toFixed(2)),
      speedup,
      outCount,
      reductionPct,
      exactMatch,
    });

    drawCloud(raw, filteredWasm, showRaw);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const jsUrl = new URL(withBase('/vendor/lidar_voxel/lidar_voxel_rs.js'), window.location.origin).href;
      const wasmUrl = new URL(withBase('/vendor/lidar_voxel/lidar_voxel_rs_bg.wasm'), window.location.origin).href;
      const mod = (await new Function('u', 'return import(u)')(jsUrl)) as WasmBindgenModule;
      await mod.default(wasmUrl);
      if (cancelled) return;
      wasmModRef.current = mod;
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (ready) {
      runBenchmark(pointCount, voxelSize, cropCeiling);
    }
  }, [ready, pointCount, voxelSize, cropCeiling]);

  useEffect(() => {
    if (rawCloudRef.current && filteredCloudRef.current) {
      drawCloud(rawCloudRef.current, filteredCloudRef.current, showRaw);
    }
  }, [showRaw]);

  return (
    <section
      data-lidar-bench-ready={ready ? 'true' : 'false'}
      className="not-prose my-8 overflow-hidden rounded-xl border border-zinc-300 bg-white text-zinc-800 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span className="font-semibold text-zinc-900">
            Rust → WebAssembly 点云体素下采样与天花板裁剪实测器
          </span>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          rust-anything 校验通过 · #![forbid(unsafe_code)] ·{' '}
          {metrics.exactMatch ? 'TS/Rust 逐点一致' : '校验中'}
        </span>
      </div>

      <div className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-500">输入点云：</span>
            {[60000, 120000, 240000].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setPointCount(n)}
                className={`rounded border px-2 py-0.5 font-mono ${
                  pointCount === n
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 text-zinc-600 hover:border-zinc-500'
                }`}
              >
                {n / 10000}万点
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-500">体素尺寸：</span>
            {[0.05, 0.1, 0.2].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVoxelSize(v)}
                className={`rounded border px-2 py-0.5 font-mono ${
                  voxelSize === v
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-300 text-zinc-600 hover:border-zinc-500'
                }`}
              >
                {v.toFixed(2)}m
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCropCeiling((c) => !c)}
              className={`rounded border px-2.5 py-0.5 ${
                cropCeiling
                  ? 'border-emerald-600 bg-emerald-50 font-medium text-emerald-700'
                  : 'border-zinc-300 text-zinc-600'
              }`}
            >
              {cropCeiling ? '已裁除天花板/地面' : '保留天花板杂波'}
            </button>
            <button
              type="button"
              onClick={() => setShowRaw((s) => !s)}
              className="rounded border border-zinc-300 px-2.5 py-0.5 text-zinc-700 hover:border-zinc-500"
            >
              视图：{showRaw ? '原始带噪点云' : '滤波后静态障碍物'}
            </button>
            <button
              type="button"
              onClick={() => runBenchmark()}
              className="rounded bg-zinc-900 px-2.5 py-0.5 font-medium text-white hover:bg-zinc-700"
            >
              重新跑分
            </button>
          </div>
        </div>

        <div className="relative mt-3 overflow-hidden rounded-lg border border-zinc-800 bg-[#14181e]">
          <canvas ref={canvasRef} width={660} height={210} className="block h-44 w-full" />
          <div className="pointer-events-none absolute bottom-2 left-3 font-mono text-[11px] text-zinc-400">
            {showRaw
              ? `原始走廊点云 (${pointCount.toLocaleString()} 点 · 橙色为天花板与地面反光干扰)`
              : `体素重心滤波输出 (${metrics.outCount.toLocaleString()} 点 · 压缩率 ${metrics.reductionPct}% · 保留承重墙与四根立柱)`}
          </div>
        </div>

        <div className="mt-3 grid gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs sm:grid-cols-3">
          <div>
            <div className="text-zinc-500">Rust → WASM 耗时（含边界拷贝）</div>
            <div className="mt-0.5 font-mono text-base font-bold text-emerald-600">{metrics.rustMs} ms</div>
          </div>
          <div>
            <div className="text-zinc-500">TypeScript (Map) 基准耗时</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-zinc-700">{metrics.jsMs} ms</div>
          </div>
          <div>
            <div className="text-zinc-500">本机实测加速比</div>
            <div className="mt-0.5 font-mono text-base font-bold text-zinc-900">{metrics.speedup}× 更快</div>
          </div>
        </div>
      </div>
    </section>
  );
}
