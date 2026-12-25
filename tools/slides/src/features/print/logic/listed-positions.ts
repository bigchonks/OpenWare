/** The positions that a slide number or a range such as 5-12 names, or undefined for anything else. */
function namedPositions(part: string, count: number): number[] | undefined {
	const found = /^\s*(\d{1,9})\s*(?:-\s*(\d{1,9})\s*)?$/.exec(part);
	if (found === null) return undefined;
	const first = Number(found[1]);
	const last = Number(found[2] ?? found[1]);
	if (first < 1 || last > count || first > last) return undefined;
	return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** The positions that slide numbers and ranges such as 1, 3, 5-12 name among `count` slides, each once and in order. Undefined when they hold anything else. */
export function listedPositions(numbers: string, count: number): number[] | undefined {
	const named = new Set<number>();
	for (const part of numbers.split(",")) {
		const positions = namedPositions(part, count);
		if (positions === undefined) return undefined;
		for (const position of positions) named.add(position);
	}
	return [...named].sort((a, b) => a - b);
}
