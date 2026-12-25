/** A line as it is drawn: the first and last place of the text cursor in it, and how far right each of its places is. */
interface TextLine {
	readonly start: number;
	readonly end: number;
	readonly places: readonly number[];
}

interface Spacing {
	readonly unit: "lines" | "points";
	readonly value: number;
}

/** A paragraph broken into lines, with what the room it takes depends on. Lengths are points. */
interface LaidParagraph {
	/** Its lines, as if it were all of the text. */
	readonly lines: readonly TextLine[];
	/** The size of each of its characters. */
	readonly sizes: readonly number[];
	/** The size that an empty line of it is as high as. */
	readonly endSize: number;
	readonly marginLeft: number;
	readonly indent: number;
	readonly lineSpacing: Spacing;
	readonly spaceBefore: Spacing;
	readonly spaceAfter: Spacing;
}

/** The height of a line of single spacing, as a share of the text's size. */
const LINE = 1.2;

function heightOf({ unit, value }: Spacing, size: number): number {
	return unit === "points" ? value : value * LINE * size;
}

function lineHeight({ sizes, endSize, lineSpacing }: LaidParagraph, line: TextLine): number {
	const size = sizes
		.slice(line.start, line.end)
		.reduce((largest, each) => Math.max(largest, each), endSize);
	return heightOf(lineSpacing, size);
}

function paragraphHeight(paragraph: LaidParagraph, isFirst: boolean): number {
	const { lines, endSize, spaceBefore, spaceAfter } = paragraph;
	const before = isFirst ? 0 : heightOf(spaceBefore, endSize);
	const height = lines.reduce((total, line) => total + lineHeight(paragraph, line), 0);
	return before + height + heightOf(spaceAfter, endSize);
}

function paragraphWidth({ lines, marginLeft, indent }: LaidParagraph): number {
	return lines.reduce((widest, { places }, index) => {
		const length = (places.at(-1) ?? 0) - (places[0] ?? 0);
		const inset = marginLeft + (index === 0 ? indent : 0);
		return Math.max(widest, inset + length);
	}, 0);
}

/** The room that a text takes: as wide as its longest line, and as high as all of them. */
export function fittedSize(paragraphs: readonly LaidParagraph[]): {
	width: number;
	height: number;
} {
	return {
		width: Math.max(0, ...paragraphs.map(paragraphWidth)),
		height: paragraphs.reduce(
			(total, paragraph, index) => total + paragraphHeight(paragraph, index === 0),
			0,
		),
	};
}
