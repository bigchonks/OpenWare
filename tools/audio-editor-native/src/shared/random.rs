//! Random numbers for generated noise, from a xorshift generator seeded by the clock, so each
//! generation differs.

use std::time::{SystemTime, UNIX_EPOCH};

/// A generator of random numbers.
pub struct Random(u64);

impl Random {
    /// A generator seeded by the clock.
    pub fn seeded() -> Random {
        let now = SystemTime::now().duration_since(UNIX_EPOCH);
        let nanos = now.map_or(0, |since| since.as_nanos() as u64);
        Random((nanos ^ 0x9E37_79B9_7F4A_7C15) | 1)
    }

    /// The next number, evenly spread from -1 to 1.
    pub fn signed(&mut self) -> f64 {
        let state = &mut self.0;
        *state ^= *state >> 12;
        *state ^= *state << 25;
        *state ^= *state >> 27;
        let bits = state.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 11;
        bits as f64 / (1_u64 << 53) as f64 * 2.0 - 1.0
    }
}
