use crate::{Buckets, Column, Scratch, Values, bars, lttb, points, spans};
use alloc::vec::Vec;

struct Lane {
    wide: Vec<f64>,
    narrow: Vec<f32>,
    is_wide: bool,
    rows: usize,
}

impl Lane {
    const fn new() -> Self {
        Self {
            wide: Vec::new(),
            narrow: Vec::new(),
            is_wide: false,
            rows: 0,
        }
    }

    fn reserve(&mut self, rows: usize, is_wide: bool) -> *mut u8 {
        (self.rows, self.is_wide) = (rows, is_wide);
        if is_wide {
            grow(&mut self.wide, rows);
            self.wide.as_mut_ptr().cast()
        } else {
            grow(&mut self.narrow, rows);
            self.narrow.as_mut_ptr().cast()
        }
    }

    fn column(&self, [origin, scale]: [f64; 2]) -> Column<'_> {
        let values = if self.is_wide {
            Values::Wide(&self.wide[..self.rows])
        } else {
            Values::Narrow(&self.narrow[..self.rows])
        };
        Column {
            values,
            origin,
            scale,
        }
    }
}

fn grow<T: Default + Clone>(values: &mut Vec<T>, rows: usize) {
    if values.len() < rows {
        values.resize(rows, T::default());
    }
}

/// Everything the kernels read and write. Nothing in here is ever freed, only
/// reused, so a frame allocates no memory once the buffers are large enough.
pub struct Reducer {
    /// X, then the lowest and the highest values.
    lanes: [Lane; 3],
    x_frame: [f64; 2],
    y_frame: [f64; 2],
    scratch: Scratch,
    pub out: Vec<f32>,
}

impl Reducer {
    pub const fn new() -> Self {
        Self {
            lanes: [Lane::new(), Lane::new(), Lane::new()],
            x_frame: [0.0; 2],
            y_frame: [0.0; 2],
            scratch: Scratch::new(),
            out: Vec::new(),
        }
    }

    /// Makes room for `rows` values and returns the address to write them to.
    /// Any earlier address may be stale afterwards, because memory can grow.
    pub fn reserve(&mut self, lane: usize, rows: usize, wide: bool) -> *mut u8 {
        self.lanes[lane].reserve(rows, wide)
    }

    pub fn frame(&mut self, x_frame: [f64; 2], y_frame: [f64; 2]) {
        (self.x_frame, self.y_frame) = (x_frame, y_frame);
    }

    pub fn lttb(&mut self, buckets: Buckets, joins: [bool; 2]) {
        let x = self.lanes[0].column(self.x_frame);
        let y = self.lanes[1].column(self.y_frame);
        lttb(x, y, buckets, joins, &mut self.scratch, &mut self.out);
    }

    /// Reads the highest values from their own lane when `ranged`, else from the lowest.
    pub fn spans(&mut self, buckets: Buckets, ranged: bool) {
        let x = self.lanes[0].column(self.x_frame);
        let lo = self.lanes[1].column(self.y_frame);
        let hi = self.lanes[1 + usize::from(ranged)].column(self.y_frame);
        spans(x, lo, hi, buckets, &mut self.scratch, &mut self.out);
    }

    pub fn bars(&mut self, buckets: Buckets, ranged: bool, step: f32) {
        let x = self.lanes[0].column(self.x_frame);
        let lo = self.lanes[1].column(self.y_frame);
        let hi = self.lanes[1 + usize::from(ranged)].column(self.y_frame);
        bars(x, lo, hi, step, buckets, &mut self.scratch, &mut self.out);
    }

    pub fn points(&mut self) {
        let x = self.lanes[0].column(self.x_frame);
        let y = self.lanes[1].column(self.y_frame);
        points(x, y, &mut self.scratch, &mut self.out);
    }
}

impl Default for Reducer {
    fn default() -> Self {
        Self::new()
    }
}
