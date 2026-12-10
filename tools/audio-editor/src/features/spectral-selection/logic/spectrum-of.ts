import { fft } from "../../../shared/fft.ts";

/** The power of each frequency bin of `channels` together, summed over Hann windows of `size` samples that overlap by half. */
export function spectrumOf(channels: Float32Array[], size: number): Float64Array {
	const total = new Float64Array(size / 2);
	const hann = Float64Array.from(
		{ length: size },
		(_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
	);
	for (const samples of channels) {
		for (let from = 0; from === 0 || from + size <= samples.length; from += size / 2) {
			const [re, im] = [
				hann.map((weight, i) => weight * (samples[from + i] ?? 0)),
				new Float64Array(size),
			];
			fft(re, im);
			total.forEach((sum, k) => {
				total[k] = sum + (re[k] ?? 0) ** 2 + (im[k] ?? 0) ** 2;
			});
		}
	}
	return total;
}
