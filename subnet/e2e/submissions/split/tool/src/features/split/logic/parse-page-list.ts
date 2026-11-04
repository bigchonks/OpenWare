/** Turns "1,3" or "2-4" into zero-based page indices, or null when a page is outside 1 to `count`. */
export function parsePageList(text: string, count: number): number[] | null {
	const indices: number[] = [];
	for (const part of text.split(",")) {
		const bounds = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
		if (bounds === null) return null;
		const first = Number(bounds[1]);
		const last = Number(bounds[2] ?? bounds[1]);
		if (first < 1 || last > count || first > last) return null;
		for (let page = first; page <= last; page++) indices.push(page - 1);
	}
	return indices;
}
