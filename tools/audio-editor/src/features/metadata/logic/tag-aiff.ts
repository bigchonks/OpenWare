import { joinBytes } from "../../../shared/join-bytes.ts";

/** The AIFF file with `id3`, an ID3v2 tag, in an ID3 chunk after its other chunks; as it was when the tag is empty. */
export function tagAiff(bytes: Uint8Array, id3: Uint8Array): Uint8Array {
	if (id3.length === 0) return bytes;
	const head = new Uint8Array(8);
	head.set(new TextEncoder().encode("ID3 "), 0);
	new DataView(head.buffer).setUint32(4, id3.length);
	const tagged = joinBytes([bytes, head, id3, new Uint8Array(id3.length % 2)]);
	new DataView(tagged.buffer).setUint32(4, tagged.length - 8);
	return tagged;
}
