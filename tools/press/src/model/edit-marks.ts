import type { PressPlace } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import { replaceStretch } from "./edit-inline.ts";
import { contentOf, readElements } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { paragraphAt } from "./places.ts";
import { findChild, withChildren, type XmlElement } from "./xml.ts";

/** Marks to put at the two ends of a stretch of text, which take no characters of it. */
export interface NewMarks {
	readonly start: PressPlace;
	readonly end: PressPlace;
	readonly starting: readonly XmlElement[];
	readonly ending: readonly XmlElement[];
}

/** A change that puts marks into a paragraph at an offset. */
function marksAt(offset: number, marks: readonly XmlElement[]): ParagraphChange {
	return (paragraph) => {
		const { spans } = readElements(contentOf(paragraph));
		const own = findChild(paragraph, "w:pPr");
		const content = replaceStretch(spans, { from: offset, to: offset }, marks);
		return withChildren(paragraph, [...(own === undefined ? [] : [own]), ...content]);
	};
}

/** The changes to the paragraphs at the ends of a stretch that put its marks there. */
function changesFor(document: OpenDocument, { start, end, starting, ending }: NewMarks) {
	const first = paragraphAt(document, start);
	const last = paragraphAt(document, end);
	if (first === last && start.offset === end.offset) {
		return [{ block: first, change: marksAt(start.offset, [...starting, ...ending]) }];
	}
	return [
		{ block: last, change: marksAt(end.offset, ending) },
		{ block: first, change: marksAt(start.offset, starting) },
	];
}

/** The document's package with marks at the ends of some stretches of its text. */
export function withMarks(document: OpenDocument, added: readonly NewMarks[]): OfficePackage {
	const marks = added.flatMap((each) => changesFor(document, each));
	const changes = [...Map.groupBy(marks, ({ block }) => block)].map(([block, own]) => {
		const change: ParagraphChange = (paragraph) =>
			own.reduce((marked, each) => each.change(marked), paragraph);
		return [block, change] as const;
	});
	return changeParagraphs(document, new Map(changes));
}
