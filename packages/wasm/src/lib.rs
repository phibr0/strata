//! Bulk array work for the render worker: reduces the visible window of a
//! table to roughly one mark per pixel.
//!
//! The raw data stays in shared memory. JavaScript copies only the visible
//! window into the [`Reducer`]'s lanes, so WASM memory grows with the view, not
//! with the dataset.

#![feature(portable_simd)]
#![cfg_attr(target_arch = "wasm32", no_std)]

extern crate alloc;

mod buckets;
mod column;
#[cfg(target_arch = "wasm32")]
mod exports;
mod kernels;
mod reducer;

pub use buckets::Buckets;
pub use column::{Column, Values};
pub use kernels::{Scratch, bars, lttb, points, spans};
pub use reducer::Reducer;
