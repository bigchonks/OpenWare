/** A note of a note track: its MIDI note number, 60 for middle C (C4), and its times in seconds. */
export interface Note {
	pitch: number;
	start: number;
	end: number;
}
/** A MIDI event that matters to note tracks: a note starting or ending, or a new tempo in microseconds per beat, at its tick. */
type Event = { tick: number; kind: "on" | "off" | "tempo"; value: number };

/** The variable-length number starting at `at` in `bytes`, and where it ends. */
function varLength(bytes: Uint8Array, at: number): number[] {
	let [value, i] = [0, at];
	do value = value * 128 + ((bytes[i] ?? 0) & 0x7f);
	while ((bytes[i++] ?? 0) & 0x80);
	return [value, i];
}

/** The tempo a meta or system exclusive event after its status byte at `at` sets, if it is a Set Tempo, and where the event ends. */
function metaAt(
	bytes: Uint8Array,
	at: number,
	status: number,
	tick: number,
): [Event | undefined, number] {
	const meta = status === 0xff ? (bytes[at] ?? 0) : 0;
	const [length = 0, from = at] = varLength(bytes, status === 0xff ? at + 1 : at);
	const value = ((bytes[from] ?? 0) << 16) | ((bytes[from + 1] ?? 0) << 8) | (bytes[from + 2] ?? 0);
	return [meta === 0x51 ? { tick, kind: "tempo", value } : undefined, from + length];
}
/** The note a channel message after its status byte at `at` starts or ends, if it is a note message, and where the message ends. */
function channelAt(
	bytes: Uint8Array,
	at: number,
	status: number,
	tick: number,
): [Event | undefined, number] {
	const [type, value = 0, velocity = 0] = [status & 0xf0, bytes[at], bytes[at + 1]];
	const end = at + ((status & 0xe0) === 0xc0 ? 1 : 2);
	if (type !== 0x80 && type !== 0x90) return [undefined, end];
	return [{ tick, kind: type === 0x90 && velocity > 0 ? "on" : "off", value }, end];
}

/** The events of the track chunk `bytes` that matter to note tracks. */
function trackEvents(bytes: Uint8Array): Event[] {
	const events: Event[] = [];
	let [at, tick, running] = [0, 0, 0];
	while (at < bytes.length) {
		const [delta = 0, next = bytes.length] = varLength(bytes, at);
		tick += delta;
		const byte = bytes[next] ?? 0;
		if (byte >= 0x80) running = byte;
		const read = running >= 0xf0 ? metaAt : channelAt;
		const [event, end] = read(bytes, next + Number(byte >= 0x80), running, tick);
		if (event) events.push(event);
		at = end;
	}
	return events;
}

/** The notes of a Standard MIDI File in time order, each with its times in seconds as its tempo map gives them. */
export function readMidi(bytes: Uint8Array): Note[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const division = bytes.length >= 14 ? view.getInt16(12) : 0;
	if (new TextDecoder().decode(bytes.subarray(0, 4)) !== "MThd" || division <= 0)
		throw new Error("This is not a MIDI file that can be read.");
	const events: Event[] = [];
	for (let at = 8 + view.getUint32(4); at + 8 <= bytes.length; at += 8 + view.getUint32(at + 4))
		events.push(...trackEvents(bytes.subarray(at + 8, at + 8 + view.getUint32(at + 4))));
	events.sort((a, b) => a.tick - b.tick || Number(b.kind === "tempo") - Number(a.kind === "tempo"));
	return notesOf(events, division);
}

/** The notes `events`, in time order, start and end, at `division` ticks per beat. */
function notesOf(events: Event[], division: number): Note[] {
	const [notes, open] = [[] as Note[], new Map<number, number>()];
	let [seconds, tick, tempo] = [0, 0, 500000];
	for (const event of events) {
		seconds += ((event.tick - tick) * tempo) / division / 1e6;
		tick = event.tick;
		if (event.kind === "tempo") tempo = event.value;
		else if (event.kind === "on") open.set(event.value, seconds);
		else if (open.has(event.value)) {
			notes.push({ pitch: event.value, start: open.get(event.value) ?? 0, end: seconds });
			open.delete(event.value);
		}
	}
	return notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}
