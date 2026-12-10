import { createStore } from "solid-js/store";

export type ScaleType = "linear-amp" | "logarithmic-db" | "linear-db";
/** Kind and bottom and top values, in dB for dB kinds. */
export interface VerticalScale {
	type: ScaleType;
	bottom: number;
	top: number;
}

/** Both off by default. */
export const [waveformShows, setWaveformShows] = createStore({ clipping: false, rms: false });

/** Full range: -1.0 to 1.0, or -60 dB to 0 dB. */
export const fullScale = (type: ScaleType = "linear-amp"): VerticalScale =>
	type === "linear-amp" ? { type, bottom: -1, top: 1 } : { type, bottom: -60, top: 0 };

/** Whether a sample reaches 16-bit full scale and is drawn clipped. */
export const isClipped = (sample: number) => Math.abs(sample) >= 1 - 1 / 32768;

const amplitude = (db: number) => 10 ** (db / 20);
/** Where `sample` is drawn: -1 at the bottom to 1 at the top. */
export function scaledHeight(sample: number, { type, bottom, top }: VerticalScale): number {
	if (type === "linear-amp") return (2 * (sample - bottom)) / (top - bottom) - 1;
	const level =
		type === "linear-db"
			? (Math.abs(sample) - amplitude(bottom)) / (amplitude(top) - amplitude(bottom))
			: (20 * Math.log10(Math.abs(sample)) - bottom) / (top - bottom);
	return Math.sign(sample) * Math.max(0, level);
}
