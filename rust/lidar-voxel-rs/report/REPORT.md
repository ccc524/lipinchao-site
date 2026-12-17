## `lidar-voxel-rs` in Rust

![lidar-voxel-rs report card](card.svg)

| | |
| --- | --- |
| Unit | `src/lib/lidar/voxel.ts` (TypeScript/JavaScript) |
| Comparison | exact |
| Recorded cases matched | 251 / 251 |
| Speedup, call included | 1.8x slower (geometric mean) |
| Fallback to the original | 0.0% (0 of 251 recorded cases) |
| Switched on | off |
| End state | bindings: the bindings stay as public API: version and document them |

| Function | Cases | Original per call | Rust per call | Speedup |
| --- | ---: | ---: | ---: | ---: |
| `filterLidarPoints` | 251 | 1.7 µs | 3.0 µs | 1.8x slower |

Measured with `rust-anything report` on x86_64, 12 cores, Windows: `diff` replays every recorded case, `bench` times them on both sides as callers call them. Reproduce: `rust-anything diff` and `rust-anything bench` in the crate folder.
