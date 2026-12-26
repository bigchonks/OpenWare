import { measureParagraph } from "./measured-text.ts";
import type { DrawnText } from "./text.ts";
import { isStacked } from "./text-direction.ts";
import { lineLength, type TextRoom } from "./text-in-box.ts";
import { type MeasuredParagraph, type TextLine, textLines } from "./text-lines.ts";

/** A tab as it is drawn, in points. */
export interface TabPlace {
	readonly width: number;
	/** How far the text after it is from where its paragraph's lines after the first start. */
	readonly landing: number;
}

/** The tabs of a line, by their offset in its paragraph. */
function tabsIn(paragraph: MeasuredParagraph, { start, places }: TextLine): [number, TabPlace][] {
	const inset = start === 0 ? paragraph.indent : 0;
	const [first = 0] = places;
	return places.slice(1).flatMap((right, index): [number, TabPlace][] => {
		const offset = start + index;
		if (paragraph.text.charAt(offset) !== "\t") return [];
		return [[offset, { width: right - (places[index] ?? 0), landing: inset + right - first }]];
	});
}

/** Whether a text has tabs, which take its lines to place. */
export function hasTabs({ paragraphs }: DrawnText): boolean {
	return paragraphs.some(({ runs }) => runs.some(({ text }) => text.includes("\t")));
}

/** The tabs of each paragraph of a text in a box, by their offset in it. */
export async function tabPlaces(
	text: DrawnText,
	box: TextRoom,
): Promise<readonly ReadonlyMap<number, TabPlace>[]> {
	const letters = { scale: text.scale, isStacked: isStacked(text.direction) };
	const room = text.wraps ? lineLength(text, box) : Number.POSITIVE_INFINITY;
	const measured = text.paragraphs.map((paragraph) => measureParagraph(paragraph, letters));
	return (await Promise.all(measured)).map(
		(paragraph) => new Map(textLines([paragraph], room).flatMap((line) => tabsIn(paragraph, line))),
	);
}
