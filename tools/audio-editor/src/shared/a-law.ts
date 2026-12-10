/** The largest 13-bit magnitude of each A-law segment. */
const SEGMENT_ENDS = [0x1f, 0x3f, 0x7f, 0xff, 0x1ff, 0x3ff, 0x7ff, 0xfff];

/** A signed 16-bit sample as a G.711 A-law byte. */
export function aLaw(sample: number): number {
	const mask = sample >= 0 ? 0xd5 : 0x55;
	const magnitude = (sample >= 0 ? sample : -sample - 1) >> 3;
	const segment = SEGMENT_ENDS.findIndex((end) => magnitude <= end);
	if (segment < 0) return 0x7f ^ mask;
	const shift = segment < 2 ? 1 : segment;
	return ((segment << 4) | ((magnitude >> shift) & 0x0f)) ^ mask;
}
