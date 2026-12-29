import {
	automaticStyle,
	paragraphTaken,
	takenFormats,
	withoutTaken,
	withTaken,
} from "./automatic-styles.ts";
import { changeParagraphs, changeProperties, type ParagraphChange } from "./change-paragraphs.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	selection,
	setTypingFormat,
	typingFormat,
} from "./document.ts";
import { holdsObject } from "./drawing.ts";
import type { ParagraphData } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { paragraphAt } from "./places.ts";
import { isEmpty, type Selection } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import { selectedParts } from "./text-parts.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** What a command makes of a paragraph's own properties, a w:pPr: the same ones where it changes nothing. */
export type OwnChange = (own: XmlElement, data: ParagraphData, block: ParagraphBlock) => XmlElement;

/** What a command makes of the root of a part whose paragraphs it changes. */
type PartChange = (root: XmlElement) => XmlElement;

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
	if (selected.kind === "text" && isEmpty(selected))
		return [paragraphAt(document, { in: selected.in, ...selected.head })];
	return [...new Set(selectedParts(document, selected).map(({ paragraph }) => paragraph))];
}

const known = new WeakMap<
	Selection,
	{ document: OpenDocument; found: readonly ParagraphBlock[] }
>();

/** The paragraphs that a command acts on. The state asks for them many times over, so they are read once. */
export function selectedParagraphs(): readonly ParagraphBlock[] {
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
	return isReadOnly() || selectedParagraphs().length === 0;
}

/** Whether all the paragraphs that a command acts on pass a test, as a toggle asks before it flips. */
export function isEveryParagraph(test: (look: ParagraphLook) => boolean): boolean {
	const { looks } = currentDocument();
	const paragraphs = selectedParagraphs();
	return paragraphs.length > 0 && paragraphs.every((block) => test(looks.paragraph(block).look));
}

/** How the first of the paragraphs that a command acts on looks, or undefined when there is none. */
export function firstParagraphLook(): ParagraphLook | undefined {
	const [first] = selectedParagraphs();
	return first && currentDocument().looks.paragraph(first).look;
}

/** What a command changes in paragraphs, without those it leaves as they are. */
function changesOf(
	{ looks }: OpenDocument,
	paragraphs: readonly ParagraphBlock[],
	change: OwnChange,
): Map<ParagraphBlock, ParagraphChange> {
	const changes = new Map<ParagraphBlock, ParagraphChange>();
	for (const block of paragraphs) {
		const own = findChild(block.element, "w:pPr") ?? element("w:pPr");
		const next = change(own, looks.paragraph(block), block);
		if (next !== own) changes.set(block, (before) => changeProperties(before, () => next));
	}
	return changes;
}

/** A package with the parts that hold some paragraphs readied for what changes in them. */
function prepared(
	pack: OfficePackage,
	paragraphs: Iterable<ParagraphBlock>,
	prepare: PartChange,
): OfficePackage {
	const parts = new Set([...paragraphs].map(({ story }) => story.part));
	return [...parts].reduce(
		(ready, part) => withPart(ready, part, prepare(readPart(ready, part))),
		pack,
	);
}

/** The document's package with the formatting of some paragraphs changed. */
export function withParagraphsChanged(
	document: OpenDocument,
	paragraphs: readonly ParagraphBlock[],
	change: OwnChange,
	prepare: PartChange,
): OfficePackage {
	const changes = changesOf(document, paragraphs, change);
	const pack = prepared(document.pack, changes.keys(), prepare);
	return changeParagraphs({ pack }, changes);
}

/** Makes changes to paragraphs one step to undo. What the cursor types next keeps the look chosen for it. */
export function applyParagraphs(
	name: string,
	pack: OfficePackage,
	changes: ReadonlyMap<ParagraphBlock, ParagraphChange>,
	again: () => void,
): void {
	const typed = typingFormat();
	const repeat = () => {
		if (!hasNoParagraph()) again();
	};
	const changed = changeParagraphs({ pack }, changes);
	applyEdit({ name, pack: changed, selection: selection(), repeat });
	setTypingFormat(typed);
}

/** What a change makes of paragraphs whose styles took over some of it. */
function besideTaken(
	document: OpenDocument,
	taken: ReturnType<typeof takenFormats>,
	change: OwnChange,
): OwnChange {
	if (taken.size === 0) return change;
	return (own, data, block) => {
		const ofStyle = taken.get(automaticStyle(document, block) ?? "");
		return withoutTaken(change(own, data, block), ofStyle?.paragraph);
	};
}

/** What a command changes of the document beside its paragraphs, such as a setting. */
type DocumentChange = (document: OpenDocument) => OfficePackage;

/** Changes the formatting of the selected paragraphs, or that of their styles for those that update automatically, and what `beside` changes with it, where there is anything to change. `prepare` readies the parts that hold them for it. */
export function formatParagraphs(
	name: string,
	change: OwnChange,
	prepare: PartChange = (root) => root,
	beside: DocumentChange = ({ pack }) => pack,
): void {
	const document = currentDocument();
	const paragraphs = selectedParagraphs();
	const taken = takenFormats(document, paragraphs, paragraphTaken(document, change));
	const changes = changesOf(document, paragraphs, besideTaken(document, taken, change));
	const around = withTaken({ ...document, pack: beside(document) }, taken);
	if (changes.size === 0 && around === document.pack) return;
	const pack = prepared(around, changes.keys(), prepare);
	applyParagraphs(name, pack, changes, () => formatParagraphs(name, change, prepare, beside));
}
