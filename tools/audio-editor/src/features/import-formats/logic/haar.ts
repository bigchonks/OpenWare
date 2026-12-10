/** One level of the Haar transform of `x`, in place, on each of `stride` interleaved sequences of `n` values. */
export function haar(x: Float64Array, n: number, stride: number): void {
	for (let i = 0; i < stride; i++) {
		for (let j = 0; j < n >> 1; j++) {
			const [a, b] = [stride * 2 * j + i, stride * (2 * j + 1) + i];
			const [first, second] = [Math.SQRT1_2 * (x[a] ?? 0), Math.SQRT1_2 * (x[b] ?? 0)];
			x[a] = first + second;
			x[b] = first - second;
		}
	}
}
