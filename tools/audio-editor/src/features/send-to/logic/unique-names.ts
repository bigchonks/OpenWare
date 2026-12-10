const UNSAFE = /[\\/:*?"<>|]/g;

/** A file name for each of `names` with `extension`, safe for a file system, a later one of the same name numbered, such as drums 2.wav. */
export function uniqueNames(names: readonly string[], extension: string): string[] {
	const taken = new Set<string>();
	return names.map((name) => {
		const clean = name.replace(UNSAFE, "_").trim() || "untitled";
		let unique = clean;
		for (let copy = 2; taken.has(unique.toLowerCase()); copy++) unique = `${clean} ${copy}`;
		taken.add(unique.toLowerCase());
		return `${unique}.${extension}`;
	});
}
