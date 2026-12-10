/** How many keys show beyond the lowest and highest notes, and the octave from C4 shown at the least. */
const MARGIN = 2;
const [LOWEST, HIGHEST] = [60, 71];

/** The keys shown for `notes`, from the lowest up: their range with a margin, at least the octave from C4. */
export function keysOf(notes: { pitch: number }[] = []): number[] {
	const pitches = notes.map(({ pitch }) => pitch);
	const low = Math.max(0, Math.min(LOWEST, ...pitches) - MARGIN);
	const high = Math.min(127, Math.max(HIGHEST, ...pitches) + MARGIN);
	return Array.from({ length: high - low + 1 }, (_, i) => low + i);
}
