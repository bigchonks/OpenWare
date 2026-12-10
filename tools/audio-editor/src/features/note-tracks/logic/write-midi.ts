import type { Note } from "./read-midi.ts";

/** Ticks per beat in the files it writes, at 120 beats per minute: 960 ticks a second. */
const DIVISION = 480;
const TICKS_PER_SECOND = 960;

/** `value` as a MIDI variable-length number: seven bits a byte, most significant first. */
function varLength(value: number): number[] {
	const bytes = [value & 0x7f];
	for (let rest = value >> 7; rest > 0; rest >>= 7) bytes.unshift((rest & 0x7f) | 0x80);
	return bytes;
}
/** `value` as `size` bytes, most significant first. */
const bigEndian = (value: number, size: number) =>
	Array.from({ length: size }, (_, i) => (value >> (8 * (size - 1 - i))) & 0xff);

/** A Standard MIDI File of one track at 120 beats per minute holding `notes`, each a note on and a note off on channel 1. */
export function writeMidi(notes: readonly Note[]): Uint8Array {
	const events = notes
		.flatMap(({ pitch, start, end }) => [
			[Math.round(start * TICKS_PER_SECOND), 0x90, pitch, 100],
			[Math.round(end * TICKS_PER_SECOND), 0x80, pitch, 0],
		])
		.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0));
	const track = [0, 0xff, 0x51, 3, ...bigEndian(500000, 3)];
	let tick = 0;
	for (const [at = 0, ...message] of events) {
		track.push(...varLength(at - tick), ...message);
		tick = at;
	}
	track.push(0, 0xff, 0x2f, 0);
	const text = (chunk: string) => [...new TextEncoder().encode(chunk)];
	const header = [...text("MThd"), ...bigEndian(6, 4), ...bigEndian(0, 2), ...bigEndian(1, 2)];
	const chunk = [...text("MTrk"), ...bigEndian(track.length, 4), ...track];
	return Uint8Array.from([...header, ...bigEndian(DIVISION, 2), ...chunk]);
}
