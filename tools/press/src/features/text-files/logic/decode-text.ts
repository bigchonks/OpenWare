/** The encodings that a byte order mark at the start of a file tells. */
const MARKS = [
	{ encoding: "utf-8", bytes: [0xef, 0xbb, 0xbf] },
	{ encoding: "utf-16le", bytes: [0xff, 0xfe] },
	{ encoding: "utf-16be", bytes: [0xfe, 0xff] },
] as const;

/** The text of a file: in the encoding its byte order mark tells, or else in UTF-8, or in Windows-1252 where it is no UTF-8. */
export function decodeText(bytes: Uint8Array): string {
	const marked = MARKS.find((mark) => mark.bytes.every((byte, at) => bytes[at] === byte));
	if (marked !== undefined) return new TextDecoder(marked.encoding).decode(bytes);
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder("windows-1252").decode(bytes);
	}
}
