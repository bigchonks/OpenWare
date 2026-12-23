import { changeParagraphs, changeProperties } from "./change-paragraphs.ts";
import {
	applyEdit,
	currentDocument,
	mode,
	selection,
	setTypingFormat,
	typingFormat,
} from "./document.ts";
import { holdsObject } from "./drawing.ts";
import type { OpenDocument } from "./open-document.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { paragraphAt } from "./places.ts";
import { isEmpty, type Selection } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import { selectedParts } from "./text-parts.ts";
import type { XmlElement } from "./xml.ts";

/** What a command makes of a paragraph's own properties, a w:pPr. */
type OwnChange = (own: XmlElement) => XmlElement;

/** The paragraphs that hold objects in line, or none when one of the objects floats. */
function paragraphsOfObjects(
	{ drawings }: OpenDocument,
	names: readonly string[],
): ParagraphBlock[] {
	const chosen = drawings.filter(({ drawing }) => names.some((name) => holdsObject(drawing, name)));
	const isInLine = chosen.every(({ drawing }) => drawing.wrapping === "in-line");
	return isInLine ? [...new Set(chosen.map(({ paragraph }) => paragraph))] : [];
}

function readParagraphs(document: OpenDocument, selected: Selection): readonly ParagraphBlock[] {
	if (selected.kind === "objects") return paragraphsOfObjects(document, selected.names);
	if (isEmpty(selected)) return [paragraphAt(document, { in: selected.in, ...selected.head })];
	return selectedParts(document, selected).map(({ paragraph }) => paragraph);
}

const known = new WeakMap<
	Selection,
	{ document: OpenDocument; found: readonly ParagraphBlock[] }
>();

/** The paragraphs that a command acts on. The state asks for them many times over, so they are read once. */
function selectedParagraphs(): readonly ParagraphBlock[] {
	const document = currentDocument();
	const selected = selection();
	const last = known.get(selected);
	if (last?.document === document) return last.found;
	const found = readParagraphs(document, selected);
	known.set(selected, { document, found });
	return found;
}

/** Whether no paragraph can be formatted: while Viewing, and while a floating object is selected. */
export function hasNoParagraph(): boolean {
	return mode() === "Viewing" || selectedParagraphs().length === 0;
}

/** Whether all the paragraphs that a command acts on pass a test, as a toggle asks before it flips. */
export function isEveryParagraph(test: (look: ParagraphLook) => boolean): boolean {
	const { looks } = currentDocument();
	const paragraphs = selectedParagraphs();
	return paragraphs.length > 0 && paragraphs.every((block) => test(looks.paragraph(block).look));
}

/** Changes the formatting of the selected paragraphs. What the cursor types next keeps the look chosen for it. */
export function formatParagraphs(name: string, change: OwnChange): void {
	const document = currentDocument();
	const typed = typingFormat();
	const changeParagraph = (before: XmlElement) => changeProperties(before, change);
	const changes = new Map(selectedParagraphs().map((block) => [block, changeParagraph]));
	const repeat = () => {
		if (!hasNoParagraph()) formatParagraphs(name, change);
	};
	const pack = changeParagraphs(document, changes);
	applyEdit({ name, pack, selection: selection(), repeat });
	setTypingFormat(typed);
}
