import type { TextRange } from "./document.ts";
import { actedText, textObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import type { DrawnParagraph } from "./text.ts";
import { changeBodies } from "./text-body.ts";
import { changeParagraphs } from "./text-edit.ts";
import type { XmlElement } from "./xml.ts";

/** An object with the paragraphs of its text that paragraph commands act on, by index. */
interface ChosenParagraphs {
	readonly object: DrawnObject;
	readonly paragraphs: ReadonlyMap<number, DrawnParagraph>;
}

/** Changes paragraph properties, an a:pPr, given the paragraph as it is drawn. */
export type ParagraphChange = (properties: XmlElement, paragraph: DrawnParagraph) => XmlElement;

/** The paragraphs holding the text cursor or some of the selected text, by index. */
export function paragraphsAt(
	paragraphs: readonly DrawnParagraph[],
	range: TextRange,
): [number, DrawnParagraph][] {
	const found: [number, DrawnParagraph][] = [];
	let start = 0;
	for (const [index, paragraph] of paragraphs.entries()) {
		const end = paragraph.runs.reduce((total, run) => total + run.text.length, start);
		const startsInside = start < range.end || start === range.start;
		if (startsInside && range.start <= end) found.push([index, paragraph]);
		start = end + 1;
	}
	return found;
}

/** What paragraph commands act on: the paragraphs being edited, or every one of the selected objects. */
function chosenParagraphs(): ChosenParagraphs[] {
	const range = actedText();
	return textObjects().map((object) => {
		const paragraphs = object.text?.paragraphs ?? [];
		const chosen = range === null ? paragraphs.entries() : paragraphsAt(paragraphs, range);
		return { object, paragraphs: new Map(chosen) };
	});
}

/** The paragraphs that paragraph commands act on, as they are drawn. */
export function paragraphsNow(): DrawnParagraph[] {
	return chosenParagraphs().flatMap(({ paragraphs }) => [...paragraphs.values()]);
}

/** Changes the properties of the paragraphs that paragraph commands act on, in the open presentation or in `from`, which has parts added that the change needs. */
export function formatParagraphs(change: ParagraphChange, from?: OfficePackage): void {
	changeBodies(
		chosenParagraphs(),
		(body, { paragraphs }) =>
			changeParagraphs(body, (properties, index) => {
				const paragraph = paragraphs.get(index);
				return paragraph && change(properties, paragraph);
			}),
		from,
	);
}
