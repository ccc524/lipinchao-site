//! The Rust port of `src/lib/lidar/voxel.ts`.
//!
//! Zero-unsafe (`#![forbid(unsafe_code)]`) single-pass 3D LiDAR ceiling/floor crop,
//! open-addressing spatial-hash voxel centroid downsampling, and sparse dynamic outlier filter.

#![forbid(unsafe_code)]

const EMPTY_KEY: u64 = u64::MAX;
const MAX_VOXEL_COORD: f32 = 1_048_575.0;

#[inline]
fn pack_voxel_key(ix: i32, iy: i32, iz: i32) -> u64 {
    let ux = ((ix + 1_048_576) as u64) & 0x1F_FFFF;
    let uy = ((iy + 1_048_576) as u64) & 0x1F_FFFF;
    let uz = ((iz + 1_048_576) as u64) & 0x1F_FFFF;
    (ux << 42) | (uy << 21) | uz
}

#[inline]
fn mix_hash(mut k: u64) -> usize {
    k ^= k >> 33;
    k = k.wrapping_mul(0xff51_afd7_ed55_8ccd);
    k ^= k >> 33;
    k as usize
}

/// Port of `filterLidarPoints` (`src/lib/lidar/voxel.ts:19`).
pub fn filter_lidar_points(
    pts: Vec<f64>,
    z_min: f64,
    z_max: f64,
    voxel_size: f64,
    min_pts: f64,
) -> Result<Vec<f64>, String> {
    if !voxel_size.is_finite() || voxel_size <= 1e-4 {
        return Err(String::from("RangeError: voxelSize must be > 0.0001"));
    }
    if !z_min.is_finite() || !z_max.is_finite() || z_min > z_max {
        return Err(String::from("RangeError: invalid z range"));
    }
    let num_points = pts.len() / 3;
    if num_points == 0 || min_pts.is_nan() || min_pts == f64::INFINITY {
        return Ok(Vec::new());
    }

    let inv_f = (1.0_f64 / voxel_size) as f32;
    if !inv_f.is_finite() || inv_f <= 0.0 {
        return Ok(Vec::new());
    }
    let trunc_min = min_pts.trunc();
    let threshold_f64 = if trunc_min > 1.0 { trunc_min } else { 1.0 };

    let cap = (num_points.saturating_mul(2)).next_power_of_two().max(64);
    let mask = cap - 1;

    let mut keys = vec![EMPTY_KEY; cap];
    let mut acc = vec![[0.0_f32; 3]; cap];
    let mut counts = vec![0_u32; cap];
    let mut occupied = Vec::<usize>::with_capacity(num_points.min(cap / 2));

    for i in 0..num_points {
        let base = i * 3;
        let x = pts[base];
        let y = pts[base + 1];
        let z = pts[base + 2];
        if !x.is_finite() || !y.is_finite() || !z.is_finite() {
            continue;
        }
        if z < z_min || z > z_max {
            continue;
        }

        let fx = x as f32;
        let fy = y as f32;
        let fz = z as f32;
        let sx = fx * inv_f;
        let sy = fy * inv_f;
        let sz = fz * inv_f;
        if !sx.is_finite()
            || !sy.is_finite()
            || !sz.is_finite()
            || sx.abs() > MAX_VOXEL_COORD
            || sy.abs() > MAX_VOXEL_COORD
            || sz.abs() > MAX_VOXEL_COORD
        {
            continue;
        }

        let ix = sx.floor() as i32;
        let iy = sy.floor() as i32;
        let iz = sz.floor() as i32;
        let key = pack_voxel_key(ix, iy, iz);

        let mut slot = mix_hash(key) & mask;
        loop {
            let cur = keys[slot];
            if cur == key {
                acc[slot][0] += fx;
                acc[slot][1] += fy;
                acc[slot][2] += fz;
                counts[slot] += 1;
                break;
            } else if cur == EMPTY_KEY {
                keys[slot] = key;
                acc[slot] = [fx, fy, fz];
                counts[slot] = 1;
                occupied.push(slot);
                break;
            }
            slot = (slot + 1) & mask;
        }
    }

    let mut out = Vec::<f64>::with_capacity(occupied.len() * 3);
    for &slot in &occupied {
        let c = counts[slot];
        if f64::from(c) >= threshold_f64 {
            let inv_c = (1.0_f64 / f64::from(c)) as f32;
            let cx = f64::from(acc[slot][0] * inv_c) + 0.0;
            let cy = f64::from(acc[slot][1] * inv_c) + 0.0;
            let cz = f64::from(acc[slot][2] * inv_c) + 0.0;
            out.push(cx);
            out.push(cy);
            out.push(cz);
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::filter_lidar_points;

    #[test]
    fn crops_ceiling_merges_voxels_and_drops_sparse_outliers() {
        // Voxel A (0.12..0.16, -2.18..-2.16, 1.02..1.06): 3 wall points -> centroid kept
        // Ceiling point (0.15, -2.17, 2.55): z > 2.1 -> cropped
        // Floor reflection (0.15, -2.17, 0.02): z < 0.1 -> cropped
        // Sparse pedestrian outlier (1.50, 0.20, 0.90): 1 point < minPts=2 -> dropped
        let pts = vec![
            0.12, -2.18, 1.02, // A1
            0.15, -2.17, 2.55, // ceiling
            0.14, -2.16, 1.04, // A2
            1.50, 0.20, 0.90, // sparse outlier
            0.16, -2.17, 1.06, // A3
            0.15, -2.17, 0.02, // floor noise
        ];
        let res = filter_lidar_points(pts, 0.1, 2.1, 0.1, 2.0);
        assert!(res.is_ok());
        if let Ok(v) = res {
            assert_eq!(v.len(), 3);
            assert!((v[0] - 0.14).abs() < 1e-6);
            assert!((v[1] - (-2.17)).abs() < 1e-6);
            assert!((v[2] - 1.04).abs() < 1e-6);
        }
    }

    #[test]
    fn rejects_invalid_voxel_size_and_z_range() {
        assert_eq!(
            filter_lidar_points(vec![1.0, 2.0, 1.0], 0.0, 2.0, 0.0, 1.0),
            Err(String::from("RangeError: voxelSize must be > 0.0001"))
        );
        assert_eq!(
            filter_lidar_points(vec![1.0, 2.0, 1.0], 2.5, 1.0, 0.1, 1.0),
            Err(String::from("RangeError: invalid z range"))
        );
    }

    #[test]
    fn handles_nan_inf_and_out_of_range_coordinates() {
        let pts = vec![f64::NAN, 0.0, 1.0, 1e30, 0.0, 1.0, -0.0, -0.0, 0.5];
        let res = filter_lidar_points(pts, 0.1, 2.0, 0.1, 1.0);
        assert_eq!(res, Ok(vec![0.0, 0.0, 0.5]));
        // Positive zero check
        if let Ok(v) = res {
            assert!(v[0].is_sign_positive());
            assert!(v[1].is_sign_positive());
        }
    }
}
