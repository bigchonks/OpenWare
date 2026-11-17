export interface MidiNote {
	/** The MIDI note number: 60 is middle C. */
	note: number;
	velocity: number;
	start: number;
	end: number;
}

/** A variable-length quantity, which a MIDI file writes in at most 4 bytes. */
function readVarLength(bytes: Uint8Array, at: number): [value: number, next: number] {
	let value = 0;
	for (let next = at; next < at + 4; ) {
		const byte = bytes[next++] as number;
		value = (value << 7) | (byte & 0x7f);
		if ((byte & 0x80) === 0) return [value, next];
	}
	throw new Error("a MIDI variable-length value is longer than 4 bytes");
}

interface TrackEvent {
	tick: number;
	kind: "on" | "off" | "tempo";
	note: number;
	value: number;
}

type Read = [event: Omit<TrackEvent, "tick"> | undefined, next: number];

/** A meta event (status 0xff) or a system exclusive message; only tempo changes are kept. */
function readMetaOrSysex(track: Uint8Array, status: number, at: number): Read {
	const type = status === 0xff ? (track[at] as number) : -1;
	const [length, data] = readVarLength(track, status === 0xff ? at + 1 : at);
	if (type !== 0x51) return [undefined, data + length];
	const bytes = [track[data], track[data + 1], track[data + 2]] as number[];
	const tempo = ((bytes[0] as number) << 16) | ((bytes[1] as number) << 8) | (bytes[2] as number);
	return [{ kind: "tempo", note: 0, value: tempo }, data + length];
}

/** A channel message; only note on and note off are kept, a note on at velocity 0 counting as off. */
function readChannelMessage(track: Uint8Array, status: number, at: number): Read {
	const type = status & 0xf0;
	const [note, velocity] = [track[at] as number, track[at + 1] as number];
	const next = at + (type === 0xc0 || type === 0xd0 ? 1 : 2);
	if (type === 0x90 && velocity > 0) return [{ kind: "on", note, value: velocity }, next];
	if (type === 0x80 || type === 0x90) return [{ kind: "off", note, value: 0 }, next];
	return [undefined, next];
}

function trackEvents(track: Uint8Array): TrackEvent[] {
	const events: TrackEvent[] = [];
	let at = 0;
	let tick = 0;
	let status = 0;
	while (at < track.length) {
		const [delta, next] = readVarLength(track, at);
		tick += delta;
		at = next;
		if ((track[at] as number) & 0x80) status = track[at++] as number;
		const system = status === 0xff || status === 0xf0 || status === 0xf7;
		const [event, after] = (system ? readMetaOrSysex : readChannelMessage)(track, status, at);
		if (event !== undefined) events.push({ tick, ...event });
		if (after <= at) throw new Error("a MIDI event ends before it starts");
		at = after;
	}
	return events;
}

/** The notes of a Standard MIDI File, timed in seconds from its tempo changes, in start order. */
export function midiNotes(bytes: Uint8Array): MidiNote[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (String.fromCharCode(...bytes.subarray(0, 4)) !== "MThd") throw new Error("not a MIDI file");
	const division = view.getUint16(12);
	const events: TrackEvent[] = [];
	let at = 8 + view.getUint32(4);
	while (at + 8 <= bytes.length) {
		const length = view.getUint32(at + 4);
		events.push(...trackEvents(bytes.subarray(at + 8, at + 8 + length)));
		at += 8 + length;
	}
	events.sort((a, b) => a.tick - b.tick || (a.kind === "tempo" ? -1 : 0));
	let seconds = 0;
	let lastTick = 0;
	let tempo = 500000;
	const open = new Map<number, { velocity: number; start: number }>();
	const notes: MidiNote[] = [];
	for (const event of events) {
		seconds += ((event.tick - lastTick) * tempo) / division / 1_000_000;
		lastTick = event.tick;
		if (event.kind === "tempo") tempo = event.value;
		else if (event.kind === "on") open.set(event.note, { velocity: event.value, start: seconds });
		else {
			const started = open.get(event.note);
			if (started !== undefined) notes.push({ note: event.note, ...started, end: seconds });
			open.delete(event.note);
		}
	}
	return notes.sort((a, b) => a.start - b.start);
}
