import { celtMode } from "./celt-mode.ts";

/** The most eighth bits each band can use in a frame of 2^`lm` short blocks and `channels` channels, as libopus's init_caps works them out. */
export function bandCaps(lm: number, channels: number): number[] {
	const { edges, cacheCaps } = celtMode();
	const bands = edges.length - 1;
	return Array.from({ length: bands }, (_, j) => {
		const bins = ((edges[j + 1] ?? 0) - (edges[j] ?? 0)) << lm;
		const cap = cacheCaps[bands * (2 * lm + channels - 1) + j] ?? 0;
		return ((cap + 64) * channels * bins) >> 2;
	});
}
