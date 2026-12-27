//! Reduces rows to marks with portable SIMD, so `cargo bench` measures the
//! same code natively that ships as `simd128`.

use crate::buckets::Buckets;
use crate::column::{Column, Floats, LANES};
use alloc::vec::Vec;
use core::simd::{Select, prelude::*};

/// Marks a hole in the data. WGSL may assume NaN never occurs, so gaps travel
/// to the GPU as an unmistakably large finite number instead.
pub const GAP: f32 = 1e30;

/// Rows converted at once where nothing groups them. Fits the fastest cache.
const BATCH: usize = 1024;

pub struct Scratch {
    first: Vec<f32>,
    second: Vec<f32>,
}

impl Scratch {
    pub const fn new() -> Self {
        Self {
            first: Vec::new(),
            second: Vec::new(),
        }
    }
}

impl Default for Scratch {
    fn default() -> Self {
        Self::new()
    }
}

/// Largest-Triangle-Three-Buckets: keeps the one row per bucket that best
/// preserves the line's shape.
///
/// Scaling an axis scales every triangle alike, so rows are compared as stored.
///
/// `joins` says whether the line goes on before the first and after the last
/// bucket, which then only serve as context. Every row this keeps depends on the
/// one before, so parts reduced on their own would not fit together. That is why
/// the last bucket before a seam keeps both its extremes, whatever came before,
/// and the next part starts from there.
pub fn lttb(
    x: Column,
    y: Column,
    buckets: Buckets,
    joins: [bool; 2],
    scratch: &mut Scratch,
    out: &mut Vec<f32>,
) {
    if buckets.size == 1 {
        return points(x, y, scratch, out);
    }
    out.clear();
    let rows = x.rows().min(y.rows());
    let count = buckets.count(rows);
    let xs = x.slice(0..rows, &mut scratch.first);
    let ys = y.slice(0..rows, &mut scratch.second);
    out.reserve(count * 2 + 2);
    let mut last = None;
    let mut range = buckets.range(0, rows);
    for bucket in 0..count {
        let next = buckets.range(bucket + 1, rows);
        let (own_x, own_y) = (&xs[range.clone()], &ys[range]);
        let (kept, shown) = if joins[0] && bucket == 0 {
            (extremes(own_y), 0)
        } else if joins[1] && bucket + 2 == count {
            (extremes(own_y), 2)
        } else if bucket + 1 == count {
            let shown = usize::from(!joins[1]);
            ([valid(own_x, own_y, true); 2], shown)
        } else if let Some(last) = last {
            let to = centroid(&xs[next.clone()], &ys[next.clone()]).unwrap_or(last);
            ([farthest(own_x, own_y, last, to); 2], 1)
        } else {
            ([valid(own_x, own_y, false); 2], 1)
        };
        for row in &kept[..shown] {
            out.extend(match *row {
                Some(row) => [x.place(own_x[row]), y.place(own_y[row])],
                None => [x.place(own_x[0]), GAP],
            });
        }
        if let Some(row) = kept[1] {
            last = Some([own_x[row], own_y[row]]);
        }
        range = next;
    }
}

/// The rows with the lowest and the highest value, in the order they appear.
fn extremes(values: &[f32]) -> [Option<usize>; 2] {
    let (low, high) = range_of(values);
    let find = |wanted: f32| values.iter().position(|&value| value == wanted);
    let [low, high] = [find(low), find(high)];
    [low.min(high), low.max(high)]
}

/// Lowest and highest value per bucket as two line points. Unlike LTTB this
/// can never drop a spike, and it accepts pre-summarized `lo`/`hi` input.
pub fn spans(
    x: Column,
    lo: Column,
    hi: Column,
    buckets: Buckets,
    scratch: &mut Scratch,
    out: &mut Vec<f32>,
) {
    envelope(x, lo, hi, None, buckets, scratch, out);
}

/// One `[center, width, lowest, highest]` bar per bucket. Bars narrower than a
/// pixel overlap, so their union is exactly this envelope.
pub fn bars(
    x: Column,
    lo: Column,
    hi: Column,
    step: f32,
    buckets: Buckets,
    scratch: &mut Scratch,
    out: &mut Vec<f32>,
) {
    envelope(x, lo, hi, Some(step), buckets, scratch, out);
}

/// Bars where there is a `step`, else spans. Values are [`GAP`] where nothing is valid.
#[inline(never)]
fn envelope(
    x: Column,
    lo: Column,
    hi: Column,
    step: Option<f32>,
    buckets: Buckets,
    scratch: &mut Scratch,
    out: &mut Vec<f32>,
) {
    out.clear();
    let rows = x.rows().min(lo.rows()).min(hi.rows());
    let same = lo.values.is(&hi.values);
    let lows = lo.slice(0..rows, &mut scratch.first);
    let highs = if same {
        lows
    } else {
        hi.slice(0..rows, &mut scratch.second)
    };
    out.reserve(buckets.count(rows) * 4);
    for range in buckets.iter(rows) {
        let first = x.place(x.at(range.start));
        let last = x.place(x.at(range.end - 1));
        let (mut min, mut max) = range_of(&lows[range.clone()]);
        if !same {
            max = range_of(&highs[range]).1;
        }
        (min, max) = if min > max {
            (GAP, GAP)
        } else {
            (lo.place(min), hi.place(max))
        };
        out.extend(match step {
            Some(step) => [
                (first + last) * 0.5,
                (last - first).abs() + step.abs(),
                min,
                max,
            ],
            None => [first, min, first, max],
        });
    }
}

pub fn points(x: Column, y: Column, scratch: &mut Scratch, out: &mut Vec<f32>) {
    out.clear();
    let rows = x.rows().min(y.rows());
    let batches = Buckets::new(BATCH, 0);
    for index in 0..batches.count(rows) {
        let range = batches.range(index, rows);
        let bx = x.slice(range.clone(), &mut scratch.first);
        let by = y.slice(range, &mut scratch.second);
        let (xs, x_rest) = bx.as_chunks::<LANES>();
        let (ys, y_rest) = by.as_chunks::<LANES>();
        for (&xs, &ys) in xs.iter().zip(ys) {
            let ys = Floats::from_array(ys);
            let visible = ys.simd_eq(ys).select(y.place_all(ys), Simd::splat(GAP));
            let (low, high) = x.place_all(xs.into()).interleave(visible);
            out.extend_from_slice(low.as_array());
            out.extend_from_slice(high.as_array());
        }
        for (&at, &value) in x_rest.iter().zip(y_rest) {
            let visible = if value.is_nan() { GAP } else { y.place(value) };
            out.extend([x.place(at), visible]);
        }
    }
}

fn valid(x: &[f32], y: &[f32], reverse: bool) -> Option<usize> {
    let len = x.len();
    for step in 0..len {
        let i = if reverse { len - 1 - step } else { step };
        if !x[i].is_nan() && !y[i].is_nan() {
            return Some(i);
        }
    }
    None
}

fn centroid(x: &[f32], y: &[f32]) -> Option<[f32; 2]> {
    let (xs, x_rest) = x.as_chunks::<LANES>();
    let (ys, y_rest) = y.as_chunks::<LANES>();
    let mut sum = [0.0; 2];
    let mut count = 0;
    // Most buckets of short data hold fewer rows than a register.
    if !xs.is_empty() {
        let zero = Floats::splat(0.0);
        let (mut x_sum, mut y_sum) = (zero, zero);
        let mut valid = Simd::<i32, LANES>::splat(0);
        for (&xs, &ys) in xs.iter().zip(ys) {
            let (xs, ys) = (Floats::from_array(xs), Floats::from_array(ys));
            let is_valid = xs.simd_eq(xs) & ys.simd_eq(ys);
            x_sum += is_valid.select(xs, zero);
            y_sum += is_valid.select(ys, zero);
            valid -= is_valid.to_simd();
        }
        sum = [x_sum.reduce_sum(), y_sum.reduce_sum()];
        count = valid.reduce_sum();
    }
    for (x, y) in x_rest.iter().zip(y_rest) {
        if !x.is_nan() && !y.is_nan() {
            sum[0] += x;
            sum[1] += y;
            count += 1;
        }
    }
    (count > 0).then(|| sum.map(|sum| sum / count as f32))
}

fn farthest(x: &[f32], y: &[f32], from: [f32; 2], to: [f32; 2]) -> Option<usize> {
    let (xs, x_rest) = x.as_chunks::<LANES>();
    let (ys, y_rest) = y.as_chunks::<LANES>();
    let [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    let (mut most, mut winner) = (-1.0, 0);
    // Without branches, because which row wins is hard to predict.
    let mut choose = |area: f32, row: usize| {
        let better = area > most;
        most = if better { area } else { most };
        winner = if better { row } else { winner };
    };
    if !xs.is_empty() {
        let [from_x, from_y] = from.map(Floats::splat);
        let mut best = Floats::splat(-1.0);
        let mut index = Simd::<i32, LANES>::splat(0);
        let mut current = Simd::from_array([0, 1, 2, 3]);
        for (&x, &y) in xs.iter().zip(ys) {
            let along = Floats::splat(dx) * (Floats::from_array(y) - from_y);
            let across = Floats::splat(dy) * (Floats::from_array(x) - from_x);
            let area = (along - across).abs();
            // A NaN area compares false, which skips missing rows for free.
            let better = area.simd_gt(best);
            best = better.select(area, best);
            index = better.select(current, index);
            current += Simd::splat(LANES as i32);
        }
        for lane in 0..LANES {
            choose(best[lane], index[lane] as usize);
        }
    }
    for (i, (x, y)) in x_rest.iter().zip(y_rest).enumerate() {
        let area = (dx * (y - from[1]) - dy * (x - from[0])).abs();
        choose(area, xs.len() * LANES + i);
    }
    (most >= 0.0).then_some(winner)
}

/// NaN is ignored. The lowest is larger when nothing is valid.
#[inline(never)]
fn range_of(values: &[f32]) -> (f32, f32) {
    let (chunks, rest) = values.as_chunks::<LANES>();
    let (mut min, mut max) = (f32::INFINITY, f32::NEG_INFINITY);
    let mut widen = |low: f32, high: f32| {
        min = if low < min { low } else { min };
        max = if high > max { high } else { max };
    };
    if !chunks.is_empty() {
        let mut lows = Floats::splat(f32::INFINITY);
        let mut highs = Floats::splat(f32::NEG_INFINITY);
        for &chunk in chunks {
            let values = Floats::from_array(chunk);
            lows = values.simd_lt(lows).select(values, lows);
            highs = values.simd_gt(highs).select(values, highs);
        }
        for lane in 0..LANES {
            widen(lows[lane], highs[lane]);
        }
    }
    for &value in rest {
        widen(value, value);
    }
    (min, max)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::column::Values;

    fn ramp(rows: usize) -> Vec<f32> {
        (0..rows).map(|i| i as f32).collect()
    }

    fn run(f: impl FnOnce(&mut Vec<f32>)) -> Vec<[f32; 2]> {
        let mut out = Vec::new();
        f(&mut out);
        out.as_chunks::<2>().0.to_vec()
    }

    fn column(values: &[f32]) -> Column<'_> {
        Column {
            values: Values::Narrow(values),
            origin: 0.0,
            scale: 1.0,
        }
    }

    #[test]
    fn epoch_timestamps_keep_millisecond_precision() {
        let start = 1_790_000_000_000.0;
        let times: Vec<f64> = [0.0, 1.0, 500.0, 999.0, 1000.0].map(|ms| start + ms).into();
        let x = Column {
            values: Values::Wide(&times),
            origin: start,
            scale: 1e-3,
        };
        let points = run(|out| points(x, column(&ramp(5)), &mut Scratch::new(), out));
        assert_eq!(
            points.iter().map(|[x, _]| *x).collect::<Vec<_>>(),
            [0.0, 0.001, 0.5, 0.999, 1.0]
        );
    }

    #[test]
    fn both_widths_reduce_to_the_same_marks() {
        let y: Vec<f32> = (0..1000).map(|i| ((i * 7919) % 1009) as f32).collect();
        let wide: Vec<f64> = y.iter().map(|&y| f64::from(y)).collect();
        let x: Vec<f64> = (0..1000).map(f64::from).collect();
        let x = Column {
            values: Values::Wide(&x),
            origin: 100.0,
            scale: 0.5,
        };
        let narrow = Column {
            values: Values::Narrow(&y),
            origin: 8.0,
            scale: 0.25,
        };
        let wide = Column {
            values: Values::Wide(&wide),
            ..narrow
        };
        let buckets = Buckets::new(64, 5);
        assert_eq!(
            run(|out| lttb(x, narrow, buckets, [false; 2], &mut Scratch::new(), out)),
            run(|out| lttb(x, wide, buckets, [false; 2], &mut Scratch::new(), out))
        );
        assert_eq!(
            run(|out| spans(x, narrow, narrow, buckets, &mut Scratch::new(), out)),
            run(|out| spans(x, wide, wide, buckets, &mut Scratch::new(), out))
        );
        assert_eq!(
            run(|out| points(x, narrow, &mut Scratch::new(), out)),
            run(|out| points(x, wide, &mut Scratch::new(), out))
        );
    }

    #[test]
    fn lttb_keeps_the_spike_and_both_ends() {
        let x = ramp(1000);
        let mut y = vec![0.0; 1000];
        y[437] = 50.0;
        let points = run(|out| {
            lttb(
                column(&x),
                column(&y),
                Buckets::new(100, 0),
                [false; 2],
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(points.len(), 10);
        assert_eq!(points[0], [0.0, 0.0]);
        assert_eq!(points[9], [999.0, 0.0]);
        assert!(points.contains(&[437.0, 50.0]));
    }

    #[test]
    fn lttb_with_single_row_buckets_is_the_identity() {
        let (x, y) = (ramp(9), ramp(9));
        let points = run(|out| {
            lttb(
                column(&x),
                column(&y),
                Buckets::new(1, 0),
                [false; 2],
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(points, (0..9).map(|i| [i as f32; 2]).collect::<Vec<_>>());
    }

    #[test]
    fn parts_of_a_line_fit_together() {
        let x = ramp(240);
        // One peak per bucket of 10 rows, up and down in turns.
        let y: Vec<f32> = (0..240)
            .map(|i| match (i % 10 == i / 10 % 7, i / 10 % 2) {
                (false, _) => 0.0,
                (_, 0) => 1.0,
                _ => -1.0,
            })
            .collect();
        let part = |from: usize, to: usize, joins: [bool; 2]| {
            run(|out| {
                let (x, y) = (column(&x[from..to]), column(&y[from..to]));
                lttb(x, y, Buckets::new(10, 0), joins, &mut Scratch::new(), out)
            })
        };
        let mut line = part(0, 90, [false, true]);
        assert_eq!(line.len(), 9);
        line.extend(part(70, 170, [true, true]));
        line.extend(part(150, 240, [true, false]));
        assert_eq!(line.len(), 24 + 2);
        assert!(line.is_sorted_by_key(|point| point[0]));
        // Between two peaks on the same side, the line returns to the middle or beyond.
        for peaks in line[1..line.len() - 1].windows(2) {
            assert!(peaks[0][1] * peaks[1][1] <= 0.0, "{peaks:?}");
        }
    }

    #[test]
    fn short_buckets_follow_the_same_rules_as_long_ones() {
        let x = ramp(12);
        let y = [
            0.0,
            0.0,
            9.0,
            0.0,
            0.0,
            0.0,
            f32::NAN,
            0.0,
            0.0,
            -9.0,
            0.0,
            0.0,
        ];
        let buckets = Buckets::new(3, 0);
        let line = run(|out| {
            lttb(
                column(&x),
                column(&y),
                buckets,
                [false; 2],
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(line[0], [0.0, 0.0]);
        assert_eq!(line.len(), 4);
        assert!(line.iter().all(|point| point[1] != GAP));
        let envelope = run(|out| {
            spans(
                column(&x),
                column(&y),
                column(&y),
                buckets,
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(envelope[..2], [[0.0, 0.0], [0.0, 9.0]]);
        assert_eq!(envelope[6..], [[9.0, -9.0], [9.0, 0.0]]);
    }

    #[test]
    fn missing_values_become_gaps_without_hiding_neighbours() {
        let x = ramp(60);
        let mut y = vec![1.0; 60];
        y[20..40].fill(f32::NAN);
        y[45] = f32::NAN;
        let points = run(|out| {
            lttb(
                column(&x),
                column(&y),
                Buckets::new(20, 0),
                [false; 2],
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(points[1], [20.0, GAP]);
        assert_eq!(points[2][1], 1.0);
        let envelope = run(|out| {
            spans(
                column(&x),
                column(&y),
                column(&y),
                Buckets::new(20, 0),
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(envelope[..2], [[0.0, 1.0]; 2]);
        assert_eq!(envelope[2..4], [[20.0, GAP]; 2]);
        assert_eq!(envelope[4..], [[40.0, 1.0]; 2]);
    }

    #[test]
    fn spans_and_bars_preserve_extremes() {
        let x = ramp(100);
        let mut y = vec![0.0; 100];
        (y[33], y[34]) = (-7.0, 9.0);
        let line = run(|out| {
            spans(
                column(&x),
                column(&y),
                column(&y),
                Buckets::new(50, 0),
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(line, [[0.0, -7.0], [0.0, 9.0], [50.0, 0.0], [50.0, 0.0]]);
        let mut out = Vec::new();
        bars(
            column(&x),
            column(&y),
            column(&y),
            1.0,
            Buckets::new(50, 0),
            &mut Scratch::new(),
            &mut out,
        );
        assert_eq!(out[..4], [24.5, 50.0, -7.0, 9.0]);
    }

    #[test]
    fn handles_leading_gaps_mismatched_lengths_and_reversed_x_bars() {
        let x = ramp(30);
        let mut y = vec![1.0; 30];
        y[0..10].fill(f32::NAN);
        let lttb_pts = run(|out| {
            lttb(
                column(&x),
                column(&y),
                Buckets::new(10, 0),
                [false; 2],
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(lttb_pts[0], [0.0, GAP]);
        assert_eq!(lttb_pts[1], [10.0, 1.0]);

        let short_y = vec![2.0; 5];
        let span_pts = run(|out| {
            spans(
                column(&x),
                column(&short_y),
                column(&short_y),
                Buckets::new(5, 0),
                &mut Scratch::new(),
                out,
            )
        });
        assert_eq!(span_pts.len(), 2);

        let rev_x = Column {
            values: Values::Narrow(&x[..10]),
            origin: 0.0,
            scale: -1.0,
        };
        let mut out = Vec::new();
        bars(
            rev_x,
            column(&short_y),
            column(&short_y),
            -1.0,
            Buckets::new(5, 0),
            &mut Scratch::new(),
            &mut out,
        );
        assert_eq!(out[1], 5.0);
    }
}
