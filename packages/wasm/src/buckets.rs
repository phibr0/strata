use core::ops::Range;

/// Groups rows into buckets whose edges sit at fixed multiples of `size` in the
/// table's own row numbering. A window that starts `phase` rows into a bucket
/// still shares every later edge, so panning never reshuffles the picture.
#[derive(Clone, Copy, Debug)]
pub struct Buckets {
    pub size: usize,
    pub phase: usize,
}

impl Buckets {
    pub fn new(size: usize, phase: usize) -> Self {
        let size = size.max(1);
        Self {
            size,
            phase: phase % size,
        }
    }

    pub fn count(self, rows: usize) -> usize {
        if rows == 0 {
            0
        } else {
            (rows + self.phase).div_ceil(self.size)
        }
    }

    pub fn range(self, bucket: usize, rows: usize) -> Range<usize> {
        let start = (bucket * self.size).saturating_sub(self.phase);
        let end = ((bucket + 1) * self.size - self.phase).min(rows);
        start..end
    }

    pub fn iter(self, rows: usize) -> impl Iterator<Item = Range<usize>> {
        (0..self.count(rows)).map(move |bucket| self.range(bucket, rows))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn covers_every_row_once() {
        for phase in 0..8 {
            let rows: Vec<_> = Buckets::new(8, phase).iter(50).flatten().collect();
            assert_eq!(rows, (0..50).collect::<Vec<_>>());
        }
    }

    #[test]
    fn edges_stay_put_when_the_window_moves() {
        let edges = |start: usize| -> Vec<usize> {
            Buckets::new(16, start)
                .iter(100)
                .skip(1)
                .map(|r| r.start + start)
                .collect()
        };
        assert!(edges(5).iter().all(|edge| edge % 16 == 0));
        assert_eq!(edges(5)[..4], edges(9)[..4]);
    }

    #[test]
    fn empty_window_has_no_buckets() {
        assert_eq!(Buckets::new(4, 3).iter(0).count(), 0);
    }
}
