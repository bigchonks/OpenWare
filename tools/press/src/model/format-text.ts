import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import {
	applyEdit,
	currentDocument,
	mode,
	selection,
	setTypingFormat,
	typingFormat,
} from "./document.ts";
import { formatStretch, type PropertiesChange } from "./edit-inline.ts";
import { typingProperties } from "./edit-text.ts";
import { OBJECT, readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphIn, storyAt } from "./places.ts";
import { type Properties, propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import { isEmpty, rangeOf, type Selection, type TextSelection } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { TextLook } from "./text-look.ts";
import { selectedParts, type TextPart } from "./text-parts.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The formatting of a piece of text, for a command to change. */
export interface TextFormatting {
	/** Its own character properties, a w:rPr. */
	readonly own: XmlElement;
	readonly look: TextLook;
	/** How its styles alone make it look. */
	readonly styled: TextLook;
}

/** The own character properties that a command makes of a piece of text's. */
export type FormatChange = (formatting: TextFormatting) => XmlElement;

const NO_PROPERTIES = element("w:rPr");

function styleAlone(own: Properties): Properties {
	return new Map([...own].filter(([name]) => name === "w:rStyle"));
}

/** What a change makes of the own properties of text in a paragraph. */
function changeIn(
	{ looks }: OpenDocument,
	block: ParagraphBlock,
	change: FormatChange,
): PropertiesChange {
	return (before) => {
		const own = before ?? NO_PROPERTIES;
		const properties = propertiesOf(own);
		const changed = change({
			own,
			look: looks.textIn(block, properties),
			styled: looks.textIn(block, styleAlone(properties)),
		});
		return changed.children.length === 0 ? undefined : changed;
	};
}

/** A paragraph with its mark's properties changed. */
function withMark(paragraph: XmlElement, change: PropertiesChange): XmlElement {
	const own = findChild(paragraph, "w:pPr") ?? element("w:pPr");
	const mark = change(findChild(own, "w:rPr"));
	const changed = mark === undefined ? withoutProperties(own, "w:rPr") : withProperty(own, mark);
	const content = childElements(paragraph).filter((each) => each.name !== "w:pPr");
	return withChildren(paragraph, changed.children.length === 0 ? content : [changed, ...content]);
}

function withText(paragraph: XmlElement, part: TextPart, change: PropertiesChange): XmlElement {
	const own = childElements(paragraph).filter((each) => each.name === "w:pPr");
	const content = formatStretch(readInline(paragraph).spans, part, change);
	return withChildren(paragraph, [...own, ...content]);
}

/** What a change of its text's formatting makes of each paragraph that parts are of. */
export function formatChanges(
	document: OpenDocument,
	parts: readonly TextPart[],
	change: FormatChange,
): Map<ParagraphBlock, ParagraphChange> {
	return new Map(
		parts.map((part) => {
			const ofRun = changeIn(document, part.paragraph, change);
			const changeParagraph = (before: XmlElement) => {
				const formatted = withText(before, part, ofRun);
				return part.mark ? withMark(formatted, ofRun) : formatted;
			};
			return [part.paragraph, changeParagraph];
		}),
	);
}

/** The paragraph a cursor is in, and the own properties of what is typed next there. */
function typingAt(document: OpenDocument, selected: TextSelection) {
	const story = storyAt(document, selected.in);
	const block = paragraphIn(story, selected.head.paragraph);
	const own = typingFormat() ?? typingProperties(story, rangeOf(selected));
	return { block, own };
}

/** Changes the formatting of what is typed next at the cursor. */
export function formatTyping(selected: TextSelection, change: FormatChange): void {
	const document = currentDocument();
	const { block, own } = typingAt(document, selected);
	setTypingFormat(changeIn(document, block, change)(own) ?? NO_PROPERTIES);
}

/** Changes the formatting of the selected text, of the word the cursor is in, or else of what is typed next. */
export function formatSelection(name: string, change: FormatChange): void {
	const document = currentDocument();
	const selected = selection();
	const parts = selectedParts(document, selected);
	if (parts.length > 0) {
		const pack = changeParagraphs(document, formatChanges(document, parts, change));
		const repeat = () => {
			if (!hasNoTextToFormat()) formatSelection(name, change);
		};
		applyEdit({ name, pack, selection: selected, repeat });
	} else if (selected.kind === "text") formatTyping(selected, change);
}

/** How the text of parts looks, or where they hold none, how their paragraphs' marks do. */
function looksOf({ looks }: OpenDocument, parts: readonly TextPart[]): TextLook[] {
	const texts = parts.flatMap(({ paragraph, from, to }) =>
		looks
			.paragraph(paragraph)
			.pieces.filter(({ start, text }) => start < to && from < start + text.length)
			.filter(({ text }) => text !== OBJECT)
			.map((piece) => piece.look),
	);
	return texts.length > 0 ? texts : parts.map(({ paragraph }) => looks.paragraph(paragraph).mark);
}

/** How the text that a command formats looks, and the text that the toolbar tells of. */
interface SelectedLooks {
	readonly acted: readonly TextLook[];
	readonly shown: readonly TextLook[];
	/** Whether objects are selected that hold no text. */
	readonly holdsNone: boolean;
}

function readSelected(document: OpenDocument, selected: Selection): SelectedLooks {
	const parts = selectedParts(document, selected);
	const looks = looksOf(document, parts);
	if (selected.kind === "objects") {
		const holdsNone = parts.every(({ from, to }) => from === to);
		return { acted: looks, shown: looks, holdsNone };
	}
	if (!isEmpty(selected)) return { acted: looks, shown: looks, holdsNone: false };
	const { block, own } = typingAt(document, selected);
	const typed = [document.looks.textIn(block, propertiesOf(own))];
	return { acted: parts.length > 0 ? looks : typed, shown: typed, holdsNone: false };
}

let last: { readonly key: readonly unknown[]; readonly looks: SelectedLooks } | undefined;

/** The looks of what is selected now. The state asks for them many times over, so they are read once. */
function selectedLooks(): SelectedLooks {
	const document = currentDocument();
	const selected = selection();
	const key = [document, selected, typingFormat()];
	if (last === undefined || key.some((each, at) => each !== last?.key[at])) {
		last = { key, looks: readSelected(document, selected) };
	}
	return last.looks;
}

/** Whether all the text that a command formats passes a test, as a toggle asks before it flips. */
export function isAllText(test: (look: TextLook) => boolean): boolean {
	const { acted } = selectedLooks();
	return acted.length > 0 && acted.every(test);
}

/** How the selected text looks, or at a cursor what is typed next: several looks where it is mixed. */
export function shownLooks(): readonly TextLook[] {
	return selectedLooks().shown;
}

/** Whether the text cannot be formatted: while Viewing. */
export function isTextLocked(): boolean {
	return mode() === "Viewing";
}

/** Whether there is no text to format: while Viewing, and while the selected objects hold none. */
export function hasNoTextToFormat(): boolean {
	return isTextLocked() || selectedLooks().holdsNone;
}
