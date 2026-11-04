//! Owner-defined Criterion benchmark for the example crate's checksum.

use criterion::{Criterion, criterion_group, criterion_main};
use example_core::adler32;
use std::hint::black_box;

fn checksum(c: &mut Criterion) {
    let data: Vec<u8> = (0..1_000_000_u32).map(|i| (i % 251) as u8).collect();
    c.bench_function("adler32 1 MB", |b| b.iter(|| adler32(black_box(&data))));
}

criterion_group!(benches, checksum);
criterion_main!(benches);
