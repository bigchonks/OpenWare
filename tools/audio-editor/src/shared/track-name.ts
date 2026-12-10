/** A track's name from its file's name, without the extension. */
export function trackName(fileName: string): string {
	const dot = fileName.lastIndexOf(".");
	return dot > 0 ? fileName.slice(0, dot) : fileName;
}
