import { joinBytes } from "../../../shared/join-bytes.ts";

/** The INFO chunk id of each tag WAV files hold. */
const INFO_IDS: Record<string, string> = {
	ARTIST: "IART",
	TITLE: "INAM",
	ALBUM: "IPRD",
	TRACKNUMBER: "ITRK",
	YEAR: "ICRD",
	GENRE: "IGNR",
	COMMENTS: "ICMT",
};

/** A RIFF chunk: its id, its size, and its body padded to an even length. */
function chunk(id: string, body: Uint8Array): Uint8Array {
	const head = new Uint8Array(8);
	head.set(new TextEncoder().encode(id), 0);
	new DataView(head.buffer).setUint32(4, body.length, true);
	return joinBytes([head, body, new Uint8Array(body.length % 2)]);
}

/** The WAV file with a LIST INFO chunk after its other chunks, holding the tags WAV has ids for; as it was without any. */
export function tagWav(
	bytes: Uint8Array,
	tags: readonly (readonly [string, string])[],
): Uint8Array {
	const encoder = new TextEncoder();
	const entries = tags.flatMap(([name, value]) => {
		const id = INFO_IDS[name];
		return id && value !== "" ? [chunk(id, encoder.encode(`${value}\0`))] : [];
	});
	if (entries.length === 0) return bytes;
	const tagged = joinBytes([bytes, chunk("LIST", joinBytes([encoder.encode("INFO"), ...entries]))]);
	new DataView(tagged.buffer).setUint32(4, tagged.length - 8, true);
	return tagged;
}
