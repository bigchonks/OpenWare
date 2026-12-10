import type { RangeDecoder } from "./range-decoder.ts";

/** The time-frequency resolution change of each tf_select and coded flag, by frame size, for long then short blocks, as libopus's tf_select_table has it. */
const TF_SELECT = [
	[0, -1, 0, -1, 0, -1, 0, -1],
	[0, -1, 0, -2, 1, 0, 1, -1],
	[0, -2, 0, -3, 2, 0, 1, -1],
	[0, -2, 0, -3, 3, 0, 1, -1],
];

/** The flag of each band, each coded as a change from the band below where the frame has the bits, and whether any is set. */
function readFlags(decoder: RangeDecoder, transient: boolean, [end, budget]: number[]) {
	const flags: number[] = [];
	let logp = transient ? 2 : 4;
	let current = 0;
	let changed = 0;
	for (let band = 0; band < (end ?? 0); band++) {
		if (decoder.tell() + logp <= (budget ?? 0)) {
			current ^= Number(decoder.bitLogp(logp));
			changed |= current;
		}
		flags.push(current);
		logp = transient ? 4 : 5;
	}
	return { flags, changed };
}

/**
 * Each band's change of time-frequency resolution, as libopus's tf_decode reads it: a flag per
 * band, then tf_select where it makes a difference, looked up by the frame's size and blocks.
 */
export function decodeTimeFrequency(
	decoder: RangeDecoder,
	lm: number,
	transient: boolean,
	end: number,
): number[] {
	const budget = decoder.size * 8;
	const reserve = lm > 0 && decoder.tell() + (transient ? 2 : 4) + 1 <= budget ? 1 : 0;
	const { flags, changed } = readFlags(decoder, transient, [end, budget - reserve]);
	const row = TF_SELECT[lm] ?? [];
	const base = 4 * Number(transient);
	const matters = row[base + changed] !== row[base + 2 + changed];
	const select = reserve > 0 && matters ? Number(decoder.bitLogp(1)) : 0;
	return flags.map((flag) => row[base + 2 * select + flag] ?? 0);
}
