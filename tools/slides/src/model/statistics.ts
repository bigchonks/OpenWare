import type { SlidesStatistics } from "@openware/tool-sdk/headless";
import { everyObject, textHolders } from "./object-selection.ts";
import type { OfficePackage } from "./package.ts";
import { type DrawnSlide, readPresentation } from "./presentation.ts";
import { type PropertyPart, withPropertyValues } from "./property-part.ts";
import { plainText } from "./text.ts";
import { element } from "./xml.ts";

const EXTENDED = "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties";

/** The part that holds the counts of a saved presentation. */
const EXTENDED_PART: PropertyPart = {
	path: "docProps/app.xml",
	contentType: "application/vnd.openxmlformats-officedocument.extended-properties+xml",
	relationship:
		"http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties",
	root: element("Properties", { xmlns: EXTENDED }),
};

/** How much text a presentation holds. */
interface TextCounts {
	readonly words: number;
	/** The paragraphs that hold text. */
	readonly paragraphs: number;
}

/** Counts slides, those hidden and those whose speaker notes hold text. */
export function slideCounts(slides: readonly DrawnSlide[]): SlidesStatistics {
	return {
		slides: slides.length,
		hiddenSlides: slides.filter(({ hidden }) => hidden).length,
		notes: slides.filter(({ notes }) => notes.trim() !== "").length,
	};
}

/** Counts the words and paragraphs of slides and of their speaker notes. */
export function textCounts(slides: readonly DrawnSlide[]): TextCounts {
	const texts = slides.flatMap(({ objects, notes }) => [
		...everyObject(objects)
			.flatMap(textHolders)
			.map(({ text }) => plainText(text)),
		notes,
	]);
	const paragraphs = texts.flatMap((text) => text.split("\n")).filter((each) => each.trim() !== "");
	const words = paragraphs.flatMap((each) => each.trim().split(/\s+/));
	return { words: words.length, paragraphs: paragraphs.length };
}

/** The package with the counts of what it holds in its extended properties, where the system shows them. */
export function withStatistics(pack: OfficePackage): OfficePackage {
	const { slides } = readPresentation(pack);
	const counts = slideCounts(slides);
	const { words, paragraphs } = textCounts(slides);
	const values = Object.entries({
		Words: words,
		Paragraphs: paragraphs,
		Slides: counts.slides,
		Notes: counts.notes,
		HiddenSlides: counts.hiddenSlides,
	}).map(([name, count]) => [{ name, namespace: EXTENDED }, String(count)] as const);
	return withPropertyValues(pack, EXTENDED_PART, new Map(values));
}
