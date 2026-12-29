import { t } from "../text.ts";
import { builtInSheet, builtInStyle } from "./built-in-styles.ts";
import { changeParagraphs, changeProperties, type ParagraphChange } from "./change-paragraphs.ts";
import { applyEdit, currentDocument, selection } from "./document.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { findNamed } from "./find-named.ts";
import { hasNoParagraph, selectedParagraphs } from "./format-paragraphs.ts";
import { formatChanges, formatTyping, typingAt } from "./format-text.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, relatedPart } from "./package.ts";
import { withOnly, withoutProperties, withProperty } from "./properties.ts";
import { isEmpty, type Selection } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import { styleOptions } from "./style-options.ts";
import { readStyles, type StyleEntry } from "./styles.ts";
import type { FormatChange } from "./text-formatting.ts";
import { isWhole, piecesOf, selectedParts, type TextPart, wholePart } from "./text-parts.ts";
import { KEPT_FORMATTING } from "./text-properties.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What a new style leaves of a paragraph's own properties: those that are no formatting of the paragraph. */
export const KEPT_OF_PARAGRAPH = ["w:cnfStyle", "w:rPr", "w:sectPr", "w:pPrChange"];

/** The styles a document can use: its own, then the built-in ones that it gets once it uses them. */
export function availableStyles({ looks }: Pick<OpenDocument, "looks">): StyleEntry[] {
	const own = looks.styles.entries;
	const names = new Set(own.map(({ name }) => name));
	const others = builtInSheet(looks.theme).entries.filter(({ name }) => !names.has(name));
	return [...own, ...others].filter(({ type }) => type === "paragraph" || type === "character");
}

/** A style by its name or by another name it goes by, whatever the capitals, or undefined for none. */
export function findStyle(document: Pick<OpenDocument, "looks">, name: string) {
	const styles = availableStyles(document);
	const wanted = name.trim();
	const isWanted = (alias: string) => alias.toLowerCase() === wanted.toLowerCase();
	return findNamed(styles, wanted) ?? styles.find(({ aliases }) => aliases.some(isWanted));
}

/** The style with a name, whatever its capitals. Throws a problem when there is none. */
export function styleNamed(name: string): StyleEntry {
	const style = findStyle(currentDocument(), name);
	if (style !== undefined) return style;
	throw new Error(t("problem.no-style", { name }));
}

/** A style as a package holds it, which may not be the document's yet. */
interface HeldStyle {
	readonly pack: OfficePackage;
	readonly style: StyleEntry;
	/** The id of the character style that goes with it, if it is a linked one. */
	readonly twin: string | undefined;
}

/** A style with the package that holds it: a built-in one that the document does not have is added. */
function holdStyle(document: OpenDocument, style: StyleEntry): HeldStyle {
	const { looks, main } = document;
	const isMissing = looks.styles.idNamed(style.name) === undefined;
	const pack =
		isMissing && builtInStyle(style.name) !== undefined
			? ensureBuiltInStyle(document, style.name).pack
			: document.pack;
	const path = relatedPart(pack, main, "styles");
	const { entries } = readStyles(path === undefined ? undefined : readPart(pack, path));
	const held = entries.find(({ name }) => name === style.name) ?? style;
	const twin = entries.find(({ id, type }) => type === "character" && id === held.link);
	return { pack, style: held, twin: held.type === "paragraph" ? twin?.id : undefined };
}

/** What tells a piece of formatting from others, its value included. */
function keyOf(property: XmlElement): string {
	return JSON.stringify(property);
}

/** The character formatting that more than half of a paragraph's text has, or its mark where it holds no text. */
function commonFormatting({ looks }: OpenDocument, block: ParagraphBlock): ReadonlySet<string> {
	const { pieces } = looks.paragraph(block);
	const mark = { length: 1, own: findChild(block.element, "w:pPr/w:rPr") };
	const runs = pieces.map(({ text, run }) => ({
		length: text.length,
		own: findChild(run, "w:rPr"),
	}));
	const length = runs.reduce((sum, run) => sum + run.length, 0);
	const counts = new Map<string, number>();
	for (const run of length === 0 ? [mark] : runs) {
		for (const key of childElements(run.own).map(keyOf)) {
			counts.set(key, (counts.get(key) ?? 0) + run.length);
		}
	}
	const common = [...counts].filter(([, count]) => count * 2 > Math.max(1, length));
	return new Set(common.map(([key]) => key));
}

/** What applying a style that was just made or changed starts from. */
export interface StyleChanged {
	/** The document's package with the style as it is then. */
	readonly pack: OfficePackage;
	/** The own text formatting, a w:rPr, that went into the style, and so out of the text. */
	readonly taken: XmlElement;
	/** Whether whole paragraphs get the style even where part of one is selected. */
	readonly isForParagraphs?: boolean;
}

/** Text's own properties without the formatting that most of its paragraph had. */
function withoutCommon(common: ReadonlySet<string>): FormatChange {
	const isKept = (property: XmlElement) =>
		property.name === "w:rStyle" ||
		KEPT_FORMATTING.includes(property.name) ||
		!common.has(keyOf(property));
	return ({ own }) => withChildren(own, childElements(own).filter(isKept));
}

/** A paragraph's own properties in a style, without formatting and a list of its own. */
function propertiesInStyle(own: XmlElement, { id, isDefault }: StyleEntry): XmlElement {
	const kept = withOnly(own, KEPT_OF_PARAGRAPH);
	return isDefault ? kept : withProperty(kept, element("w:pStyle", { "w:val": id }));
}

/** A style that paragraphs get, and the text formatting that went into it from them. */
interface StyleGiven {
	readonly style: StyleEntry;
	readonly taken?: XmlElement | undefined;
}

/** What putting it in a paragraph style makes of a paragraph. */
function styleParagraph(
	document: OpenDocument,
	block: ParagraphBlock,
	{ style, taken }: StyleGiven,
): ParagraphChange {
	const common = commonFormatting(document, block);
	const clear = withoutCommon(new Set([...common, ...childElements(taken).map(keyOf)]));
	const clearText = formatChanges(document, [wholePart(block)], clear).get(block);
	return (paragraph) =>
		changeProperties(clearText?.(paragraph) ?? paragraph, (own) => propertiesInStyle(own, style));
}

/** The character style of text, or none for the default one. */
function characterChange({ id, isDefault }: Pick<StyleEntry, "id" | "isDefault">): FormatChange {
	const property = element("w:rStyle", { "w:val": id });
	return ({ own }) =>
		isDefault ? withoutProperties(own, "w:rStyle") : withProperty(own, property);
}

/** What putting them in a paragraph style makes of paragraphs. */
function styleChanges(
	document: OpenDocument,
	paragraphs: readonly ParagraphBlock[],
	given: StyleGiven,
): Map<ParagraphBlock, ParagraphChange> {
	return new Map(paragraphs.map((block) => [block, styleParagraph(document, block, given)]));
}

/** The document's package with parts of its text in a character style, or their paragraphs in one for those. */
export function withStyle(
	document: OpenDocument,
	parts: readonly TextPart[],
	wanted: StyleEntry,
): OfficePackage {
	const { pack, style } = holdStyle(document, wanted);
	const paragraphs = [...new Set(parts.map(({ paragraph }) => paragraph))];
	const changes =
		style.type === "character"
			? formatChanges(document, parts, characterChange(style))
			: styleChanges(document, paragraphs, { style });
	return changeParagraphs({ pack }, changes);
}

/** Whether the selection is text that is part of one paragraph. */
function isPartOfOne(document: OpenDocument, selected: Selection): boolean {
	if (selected.kind !== "text" || isEmpty(selected)) return false;
	const [part, ...others] = selectedParts(document, selected);
	return part !== undefined && others.length === 0 && !part.mark && !isWhole(part);
}

/** Whether a linked style goes on the selected text alone and not on its paragraph. */
function takesTwin(document: OpenDocument): boolean {
	return !styleOptions().disableLinked && isPartOfOne(document, selection());
}

/** What an edit that applies a style is called, and how it is made again. */
interface StyleCommand {
	readonly name: string;
	repeat(): void;
}

function styleParagraphs(
	command: StyleCommand,
	{ pack, style }: HeldStyle,
	taken: XmlElement | undefined,
): void {
	const document = currentDocument();
	const changes = styleChanges(document, selectedParagraphs(), { style, taken });
	applyEdit({ ...command, pack: changeParagraphs({ pack }, changes), selection: selection() });
}

/** Puts the selected text or the cursor's word in a character style, or else what is typed next. */
function styleText(command: StyleCommand, pack: OfficePackage, change: FormatChange): void {
	const document = currentDocument();
	const selected = selection();
	const parts = selectedParts(document, selected);
	if (parts.length > 0 || pack !== document.pack) {
		const changes = formatChanges(document, parts, change);
		applyEdit({ ...command, pack: changeParagraphs({ pack }, changes), selection: selected });
	}
	if (parts.length === 0 && selected.kind === "text") formatTyping(selected, change);
}

/** A change of text that takes out of it what went into its style. */
function withoutTaken(change: FormatChange, changed: StyleChanged | undefined): FormatChange {
	if (changed === undefined) return change;
	const taken = withoutCommon(new Set(childElements(changed.taken).map(keyOf)));
	return (formatting) => change({ ...formatting, own: taken(formatting) });
}

/** Puts what is selected in a style, as one step to undo with the name given, which takes the change to the style along where there is one. */
export function applyStyle(name: string, wanted: StyleEntry, changed?: StyleChanged): void {
	const document = currentDocument();
	const held = holdStyle({ ...document, pack: changed?.pack ?? document.pack }, wanted);
	const repeat = () => {
		if (!hasNoParagraph()) applyStyle(name, wanted);
	};
	const { pack, style, twin } = held;
	if (style.type === "character") {
		styleText({ name, repeat }, pack, withoutTaken(characterChange(style), changed));
	} else if (twin !== undefined && !changed?.isForParagraphs && takesTwin(document)) {
		const change = characterChange({ id: twin, isDefault: false });
		styleText({ name, repeat }, pack, withoutTaken(change, changed));
	} else {
		styleParagraphs({ name, repeat }, held, changed?.taken);
	}
}

/** The styles that the selected text shows, a character style before its paragraph's. */
function shownStyles(document: OpenDocument, selected: Selection): string[] {
	const { looks } = document;
	if (selected.kind === "objects") {
		return selectedParagraphs().map((block) => looks.paragraph(block).style);
	}
	if (selected.kind === "text" && isEmpty(selected)) {
		const { block, own } = typingAt(document, selected);
		const id = findChild(own, "w:rStyle")?.attributes["w:val"];
		return [looks.styles.nameOf(id) ?? looks.paragraph(block).style];
	}
	return selectedParts(document, selected).flatMap((part) => {
		const { style } = looks.paragraph(part.paragraph);
		const pieces = piecesOf(looks, part);
		return pieces.length === 0 ? [style] : pieces.map((piece) => piece.style ?? style);
	});
}

/** The name of the style that all of the selection is in, or "" when it holds several. */
export function selectedStyle(): string {
	const [first, ...others] = shownStyles(currentDocument(), selection());
	return first !== undefined && others.every((style) => style === first) ? first : "";
}
