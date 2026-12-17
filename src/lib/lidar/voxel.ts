/**
 * Livox Mid-360 室内三维激光点云预处理基准实现（供 rust-anything 录制、差分对齐与纯 JS 对照测速）
 *
 * 一次遍历同时完成：
 * 1. Z 轴天花板与地面反光裁剪 (zMin <= z <= zMax)
 * 2. 空间三维体素网格重心下采样 (Voxel Grid Centroid Downsampling)
 * 3. 稀疏动态行人/飞点离群噪点滤除 (单一体素点数 < minPts 予以剔除)
 */

const MAX_VOXEL_COORD = 1048575;

function packVoxelKeyBigInt(ix: number, iy: number, iz: number): bigint {
  const ux = BigInt(ix + 1048576) & 0x1fffffn;
  const uy = BigInt(iy + 1048576) & 0x1fffffn;
  const uz = BigInt(iz + 1048576) & 0x1fffffn;
  return (ux << 42n) | (uy << 21n) | uz;
}

export function filterLidarPoints(
  pts: number[],
  zMin: number,
  zMax: number,
  voxelSize: number,
  minPts: number,
): Float64Array {
  if (!Number.isFinite(voxelSize) || voxelSize <= 1e-4) {
    throw new RangeError('voxelSize must be > 0.0001');
  }
  if (!Number.isFinite(zMin) || !Number.isFinite(zMax) || zMin > zMax) {
    throw new RangeError('invalid z range');
  }
  const numPoints = Math.floor(pts.length / 3);
  if (numPoints === 0 || Number.isNaN(minPts) || minPts === Infinity) {
    return new Float64Array(0);
  }

  const invF = Math.fround(1.0 / voxelSize);
  if (!Number.isFinite(invF) || invF <= 0) {
    return new Float64Array(0);
  }
  const truncMin = Math.trunc(minPts);
  const threshold = truncMin > 1 ? truncMin : 1;

  // JS Map 保持体素首次命中的插入顺序，与 Rust 开放寻址 occupied_indices 顺序严格一致
  const cells = new Map<bigint, [number, number, number, number]>();

  for (let i = 0; i < numPoints; i++) {
    const base = i * 3;
    const x = pts[base];
    const y = pts[base + 1];
    const z = pts[base + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      continue;
    }
    if (z < zMin || z > zMax) {
      continue;
    }

    const fx = Math.fround(x);
    const fy = Math.fround(y);
    const fz = Math.fround(z);
    const sx = Math.fround(fx * invF);
    const sy = Math.fround(fy * invF);
    const sz = Math.fround(fz * invF);
    if (
      !Number.isFinite(sx) ||
      !Number.isFinite(sy) ||
      !Number.isFinite(sz) ||
      Math.abs(sx) > MAX_VOXEL_COORD ||
      Math.abs(sy) > MAX_VOXEL_COORD ||
      Math.abs(sz) > MAX_VOXEL_COORD
    ) {
      continue;
    }

    const ix = Math.floor(sx) | 0;
    const iy = Math.floor(sy) | 0;
    const iz = Math.floor(sz) | 0;
    const key = packVoxelKeyBigInt(ix, iy, iz);

    const cur = cells.get(key);
    if (cur !== undefined) {
      cur[0] = Math.fround(cur[0] + fx);
      cur[1] = Math.fround(cur[1] + fy);
      cur[2] = Math.fround(cur[2] + fz);
      cur[3] += 1;
    } else {
      cells.set(key, [fx, fy, fz, 1]);
    }
  }

  const out: number[] = [];
  for (const cell of cells.values()) {
    if (cell[3] >= threshold) {
      const invC = Math.fround(1.0 / cell[3]);
      const cx = Math.fround(cell[0] * invC) + 0;
      const cy = Math.fround(cell[1] * invC) + 0;
      const cz = Math.fround(cell[2] * invC) + 0;
      out.push(cx, cy, cz);
    }
  }
  return new Float64Array(out);
}
