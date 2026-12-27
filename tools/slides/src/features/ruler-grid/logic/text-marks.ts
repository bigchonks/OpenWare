/** A paragraph as its indents and tab stops lay it out, in points from the edge its lines start at. */
interface Paragraph {
	readonly isRightToLeft: boolean;
	readonly marginLeft: number;
	readonly indent: number;
	readonly tabs: { readonly stops: readonly { readonly position: number }[] };
}

/** Where the horizontal ruler marks the indents and tab stops of a paragraph, in points across the slide. */
interface TextMarks {
	readonly firstLine: number;
	readonly otherLines: number;
	readonly tabs: readonly number[];
}

/** The marks of a paragraph in a text whose lines reach from `left` to `right` across the slide. */
export function textMarks(
	{ isRightToLeft, marginLeft, indent, tabs }: Paragraph,
	{ left, right }: { readonly left: number; readonly right: number },
): TextMarks {
	const placeOf = (distance: number) => (isRightToLeft ? right - distance : left + distance);
	return {
		firstLine: placeOf(marginLeft + indent),
		otherLines: placeOf(marginLeft),
		tabs: tabs.stops.map(({ position }) => placeOf(position)),
	};
}
