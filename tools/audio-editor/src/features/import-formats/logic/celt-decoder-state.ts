import type { CombSetting } from "./comb-filter.ts";

/** The samples of history each channel keeps for the post-filter and the overlap. */
const HISTORY = 2048;

/** What a CELT decoder carries from frame to frame, for each of its output channels. */
export interface CeltDecoderState {
	/** 1 or 2. */
	channels: number;
	/** Each band's energy in the last frame, in log2 units, 21 per channel. */
	energies: Float64Array;
	/** The energies of the last two frames, which anti-collapse compares with. */
	previousLog: Float64Array;
	beforePreviousLog: Float64Array;
	/** Each channel's filtered output so far, 2048 samples, then half the overlap of the next frame. */
	history: Float64Array[];
	/** Each channel's de-emphasis filter memory. */
	emphasis: number[];
	postFilter: { old: CombSetting; current: CombSetting };
	/** The noise seed: the range decoder's final range of the last frame. */
	seed: number;
}

const OFF = { period: 0, gain: 0, tapset: 0 };

/** A fresh decoder of `channels` output channels, as libopus's celt_decoder_init leaves it. */
export function celtDecoderState(channels: number, overlap: number): CeltDecoderState {
	return {
		channels,
		energies: new Float64Array(42),
		previousLog: new Float64Array(42).fill(-28),
		beforePreviousLog: new Float64Array(42).fill(-28),
		history: Array.from({ length: channels }, () => new Float64Array(HISTORY + overlap)),
		emphasis: new Array<number>(channels).fill(0),
		postFilter: { old: { ...OFF }, current: { ...OFF } },
		seed: 0,
	};
}
