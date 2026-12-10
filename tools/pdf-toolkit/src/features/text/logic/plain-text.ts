/** Whether `code` is a control character that plain text does not hold; tab, line feed, form
 * feed and carriage return are allowed. */
function isBinary(code: number): boolean {
	return (code < 32 && (code < 9 || code > 13)) || code === 127;
}

/** The text in `bytes` when they are plain UTF-8 text, or null when they are not, such as an
 * image or invalid UTF-8. */
export function plainText(bytes: Uint8Array): string | null {
	if (bytes.some(isBinary)) return null;
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return null;
	}
}
