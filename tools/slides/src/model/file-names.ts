/** The names of the files that parts of a presentation were chosen as, such as photo.png, by their bytes. The presentation stores them under names of its own. */
const names = new WeakMap<Uint8Array, string>();

/** Notes the name of the file that a part's bytes come from. */
export function noteFileName(bytes: Uint8Array, name: string): void {
	names.set(bytes, name);
}

/** The name of the file that a part's bytes come from, or undefined where only the presentation tells of it. */
export function notedFileName(bytes: Uint8Array): string | undefined {
	return names.get(bytes);
}
