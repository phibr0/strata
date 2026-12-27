use criterion::{BenchmarkId, Criterion, Throughput, criterion_group, criterion_main};
use std::{hint::black_box, time::Duration};
use strata_wasm::{Buckets, Column, Scratch, Values, bars, lttb, points, spans};

/// Marks on a 2,000 pixel wide plot.
const TARGET: usize = 2_000;

fn random_walk(rows: usize) -> (Vec<f64>, Vec<f32>) {
    let (mut seed, mut value) = (12_345u32, 0f32);
    let y = (0..rows).map(|_| {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        value += seed as f32 / u32::MAX as f32 - 0.5;
        value
    });
    ((0..rows).map(|i| 1.79e12 + i as f64).collect(), y.collect())
}

fn pipeline(c: &mut Criterion) {
    let mut group = c.benchmark_group("pipeline");
    group
        .sample_size(20)
        .warm_up_time(Duration::from_millis(300))
        .measurement_time(Duration::from_secs(1));
    for rows in [100_000, 1_000_000] {
        let (x, y) = random_walk(rows);
        let buckets = Buckets::new((rows / TARGET).next_power_of_two(), 0);
        let x = Column {
            values: Values::Wide(&x),
            origin: 1.79e12,
            scale: 1e-6,
        };
        let y = Column {
            values: Values::Narrow(&y),
            origin: 0.5,
            scale: 1e-2,
        };
        let (mut scratch, mut out) = (Scratch::new(), Vec::new());
        group.throughput(Throughput::Elements(rows as u64));
        group.bench_function(BenchmarkId::new("lttb", rows), |b| {
            b.iter(|| {
                lttb(
                    black_box(x),
                    black_box(y),
                    buckets,
                    [false; 2],
                    &mut scratch,
                    &mut out,
                )
            })
        });
        group.bench_function(BenchmarkId::new("spans", rows), |b| {
            b.iter(|| {
                spans(
                    black_box(x),
                    black_box(y),
                    black_box(y),
                    buckets,
                    &mut scratch,
                    &mut out,
                )
            })
        });
        group.bench_function(BenchmarkId::new("bars", rows), |b| {
            b.iter(|| {
                bars(
                    black_box(x),
                    black_box(y),
                    black_box(y),
                    1e-6,
                    buckets,
                    &mut scratch,
                    &mut out,
                )
            })
        });
        group.bench_function(BenchmarkId::new("points", rows), |b| {
            b.iter(|| points(black_box(x), black_box(y), &mut scratch, &mut out))
        });
    }
    group.finish();
}

criterion_group!(benches, pipeline);
criterion_main!(benches);
