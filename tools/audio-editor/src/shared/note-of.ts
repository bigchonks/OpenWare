const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** Note and octave nearest a frequency in Hz, e.g. A and 4 for 440 Hz. */
export function noteOf(hz: number): { pitch: string; octave: number } {
	const note = Math.round(69 + 12 * Math.log2(hz / 440));
	return { pitch: NOTES[((note % 12) + 12) % 12] ?? "", octave: Math.floor(note / 12) - 1 };
}
