const int16 = (x: number) => (x << 16) >> 16;
/** The Q15 product of two 16-bit numbers, rounded, as libopus's FRAC_MUL16. */
const fracMul16 = (a: number, b: number) => (16384 + int16(a) * int16(b)) >> 15;
const bitLength = (value: number) => (value === 0 ? 0 : 32 - Math.clz32(value));

/** cos(π/2 · x/16384) in Q15, computed exactly as libopus does in both its encoder and decoder. */
function bitexactCos(x: number): number {
	const square = (4096 + x * x) >> 13;
	return (
		1 +
		32767 -
		square +
		fracMul16(square, -7651 + fracMul16(square, 8277 + fracMul16(-626, square)))
	);
}

/** log2(sine / cosine) in Q11, computed exactly as libopus does. */
function bitexactLog2tan(sine: number, cosine: number): number {
	const cosineBits = bitLength(cosine);
	const sineBits = bitLength(sine);
	const c = cosine << (15 - cosineBits);
	const s = sine << (15 - sineBits);
	return (
		(sineBits - cosineBits) * (1 << 11) +
		fracMul16(s, fracMul16(s, -2597) + 7932) -
		fracMul16(c, fracMul16(c, -2597) + 7932)
	);
}

/** How a split shares a band between its halves, or a stereo band between mid and side: their gains in Q15, and how many eighth bits lean to the second. */
export interface ThetaSplit {
	mid: number;
	side: number;
	delta: number;
}

/** The split of angle `theta`, in Q14 of a quarter turn, between two halves of `n` values each. */
export function thetaSplit(theta: number, n: number): ThetaSplit {
	if (theta === 0) return { mid: 32767, side: 0, delta: -16384 };
	if (theta === 16384) return { mid: 0, side: 32767, delta: 16384 };
	const mid = bitexactCos(theta);
	const side = bitexactCos(16384 - theta);
	return { mid, side, delta: fracMul16((n - 1) << 7, bitexactLog2tan(side, mid)) };
}
