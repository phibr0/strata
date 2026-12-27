use alloc::vec::Vec;
use core::ops::Range;
use core::simd::prelude::*;

/// Values handled at once. `simd128` registers hold four 32-bit floats.
pub const LANES: usize = 4;
pub type Floats = Simd<f32, LANES>;

#[derive(Clone, Copy)]
pub enum Values<'a> {
    Wide(&'a [f64]),
    Narrow(&'a [f32]),
}

impl Values<'_> {
    /// Whether both borrow the same memory.
    pub fn is(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Wide(a), Self::Wide(b)) => core::ptr::eq(a.as_ptr(), b.as_ptr()),
            (Self::Narrow(a), Self::Narrow(b)) => core::ptr::eq(a.as_ptr(), b.as_ptr()),
            _ => false,
        }
    }
}

/// Column values and how they map to view units: `(value - origin) * scale`.
///
/// Rows are compared as 32-bit floats, which is twice as many per register, and
/// only the few that a reduction keeps are mapped to view units.
#[derive(Clone, Copy)]
pub struct Column<'a> {
    pub values: Values<'a>,
    pub origin: f64,
    pub scale: f64,
}

impl Column<'_> {
    pub fn rows(&self) -> usize {
        match self.values {
            Values::Wide(values) => values.len(),
            Values::Narrow(values) => values.len(),
        }
    }

    /// Borrows `rows` directly when narrow, or converts wide values into `scratch` with SIMD.
    pub fn slice<'a>(&'a self, rows: Range<usize>, scratch: &'a mut Vec<f32>) -> &'a [f32] {
        match self.values {
            Values::Narrow(values) => &values[rows],
            // Subtracting in 64-bit first keeps the precision of large timestamps.
            Values::Wide(values) => {
                scratch.clear();
                scratch.reserve(rows.len());
                let (chunks, rest) = values[rows].as_chunks::<LANES>();
                let origin = Simd::<f64, LANES>::splat(self.origin);
                for &chunk in chunks {
                    let narrow: Floats = (Simd::from_array(chunk) - origin).cast();
                    scratch.extend_from_slice(narrow.as_array());
                }
                for &value in rest {
                    scratch.push((value - self.origin) as f32);
                }
                scratch
            }
        }
    }

    pub fn at(&self, row: usize) -> f32 {
        match self.values {
            Values::Wide(values) => (values[row] - self.origin) as f32,
            Values::Narrow(values) => values[row],
        }
    }

    pub fn place(&self, value: f32) -> f32 {
        ((f64::from(value) - self.remaining_origin()) * self.scale) as f32
    }

    pub fn place_all(&self, values: Floats) -> Floats {
        let wide: Simd<f64, LANES> = values.cast();
        ((wide - Simd::splat(self.remaining_origin())) * Simd::splat(self.scale)).cast()
    }

    fn remaining_origin(&self) -> f64 {
        match self.values {
            Values::Wide(_) => 0.0,
            Values::Narrow(_) => self.origin,
        }
    }
}
