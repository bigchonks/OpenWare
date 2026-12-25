/** The names of the files that parts of a document were chosen as, such as photo.png, which the document stores under names of its own. */
const names = new WeakMap<Uint8Array, string>();

/** Notes the name of the file that a part's bytes come from. */
export function nameStored(bytes: Uint8Array, name: string): void {
	names.set(bytes, name);
}

/** The name of the file that a part's bytes come from, or undefined where the document alone tells of it. */
export function storedName(bytes: Uint8Array): string | undefined {
	return names.get(bytes);
}
