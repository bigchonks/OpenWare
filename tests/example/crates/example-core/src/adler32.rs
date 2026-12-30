use wasm_bindgen::prelude::wasm_bindgen;

const MODULUS: u32 = 65_521;
// Largest block that cannot overflow the u32 sums before the modulo.
const BLOCK: usize = 5_552;

/// Adler-32 checksum of `data`, as used by zlib.
#[wasm_bindgen]
pub fn adler32(data: &[u8]) -> u32 {
    let (mut a, mut b) = (1_u32, 0_u32);
    for block in data.chunks(BLOCK) {
        for &byte in block {
            a += u32::from(byte);
            b += a;
        }
        a %= MODULUS;
        b %= MODULUS;
    }
    (b << 16) | a
}

#[cfg(test)]
mod tests {
    use super::adler32;

    #[test]
    fn matches_known_values() {
        assert_eq!(adler32(b""), 1);
        assert_eq!(adler32(b"Wikipedia"), 0x11E6_0398);
    }

    #[test]
    fn handles_inputs_longer_than_one_block() {
        let data = vec![0xFF_u8; 100_000];
        let naive = data.iter().fold((1_u64, 0_u64), |(a, b), &byte| {
            let a = (a + u64::from(byte)) % 65_521;
            (a, (b + a) % 65_521)
        });
        assert_eq!(u64::from(adler32(&data)), (naive.1 << 16) | naive.0);
    }
}
