/** The parts of a package that hold text. */
const TEXT_PART = /\.(xml|rels|vml)$/i;

/** The text of a part that writes back to the same bytes, or undefined for a part such as a picture, which has none. */
export function partText(path: string, bytes: Uint8Array): string | undefined {
	if (!TEXT_PART.test(path)) return undefined;
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		return undefined;
	}
}
