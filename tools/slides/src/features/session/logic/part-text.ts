/** The parts of a package that hold text, by the ends of their names. */
const TEXT_PART = /\.(xml|rels|vml)$/i;

/** The text of a part, which writes back to the same bytes, or undefined for one that has none, such as a picture. */
export function partText(path: string, bytes: Uint8Array): string | undefined {
	if (!TEXT_PART.test(path)) return undefined;
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		// It is written in another encoding.
		return undefined;
	}
}
