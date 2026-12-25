/** Where a header is on the page, from its top to the end of the slides below it. */
interface Extent {
	readonly top: number;
	readonly bottom: number;
}

/** The place among `sections`, counting from 0, that a section dropped at `y` goes before: that of the first section whose middle is below it, or the end. */
export function sectionLanding(sections: readonly Extent[], y: number): number {
	const found = sections.findIndex(({ top, bottom }) => y < (top + bottom) / 2);
	return found === -1 ? sections.length : found;
}
