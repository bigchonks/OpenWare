/**
 * Whether a file fits an accept list of extensions (".pdf"), MIME types ("application/pdf") and
 * type families ("image/*"), ignoring case. No list, or an empty one, accepts every file.
 */
export function accepts(
	file: { name: string; type: string },
	accept: readonly string[] = [],
): boolean {
	const entries = accept.map((entry) => entry.trim().toLowerCase()).filter((entry) => entry !== "");
	if (entries.length === 0) return true;
	const name = file.name.toLowerCase();
	const type = file.type.toLowerCase();
	return entries.some((entry) => {
		if (entry.startsWith(".")) return name.endsWith(entry);
		if (entry.endsWith("/*")) return type.startsWith(entry.slice(0, -1));
		return type === entry;
	});
}
