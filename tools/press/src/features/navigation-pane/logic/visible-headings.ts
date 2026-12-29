import type { ListedHeading } from "./listed-headings.ts";

/** The headings that are under no collapsed one, those collapsed being named by their keys. */
export function visibleHeadings(
	headings: readonly ListedHeading[],
	collapsed: ReadonlySet<string>,
): ListedHeading[] {
	const shown: ListedHeading[] = [];
	let hiddenBelow = Number.POSITIVE_INFINITY;
	for (const heading of headings) {
		if (heading.level > hiddenBelow) continue;
		hiddenBelow = collapsed.has(heading.key) ? heading.level : Number.POSITIVE_INFINITY;
		shown.push(heading);
	}
	return shown;
}
