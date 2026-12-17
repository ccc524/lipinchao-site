//! JS bindings for `src/lib/lidar/voxel.ts`: generated from the signatures in `port.rs` by rust-anything.
//! Regenerate with `rust-anything refresh` after changing them.

use wasm_bindgen::prelude::*;

pub mod port;

/// `filterLidarPoints`.
fn filter_lidar_points_inner(
    pts: Vec<f64>,
    z_min: f64,
    z_max: f64,
    voxel_size: f64,
    min_pts: f64,
) -> Result<Vec<f64>, String> {
    let out = port::filter_lidar_points(pts, z_min, z_max, voxel_size, min_pts)?;
    Ok(out)
}

#[wasm_bindgen(js_name = "filterLidarPoints")]
pub fn filter_lidar_points(
    pts: Vec<f64>,
    z_min: f64,
    z_max: f64,
    voxel_size: f64,
    min_pts: f64,
) -> Result<Vec<f64>, JsError> {
    crate::filter_lidar_points_inner(pts, z_min, z_max, voxel_size, min_pts)
        .map_err(|e| JsError::new(&e))
}
