import type { ChosenFormat } from "./chosen-format.ts";
import type { Arguments } from "./command.ts";
import { fontSettingsOf } from "./font-settings.ts";
import { levelOf } from "./format-lists.ts";
import type { LookedPiece } from "./looks.ts";
import type { ListLevel } from "./numbering.ts";
import { isBlank, type OpenDocument } from "./open-document.ts";
import { readParagraphLook } from "./paragraph-look.ts";
import { settingsOf } from "./paragraph-settings.ts";
import { propertiesOf, withOnly } from "./properties.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The properties of a paragraph that put it in its style and its list. */
const STYLE_AND_LIST = ["w:pStyle", "w:numPr"];

/** The settings that say one thing together, which are given together. */
const TOGETHER = [
	["spacing", "spacingBy"],
	["position", "positionBy"],
	["kerning", "kerningFrom"],
	["special", "by"],
	["lineSpacing", "at"],
];

/** The settings that differ from those before, each with what it needs beside it, but for blank ones. */
function changedSettings(before: object, after: object): Arguments {
	const earlier: Arguments = { ...before };
	const changed = Object.entries(after).filter(([name, value]) => value !== earlier[name]);
	const names = new Set(changed.map(([name]) => name));
	const touched = TOGETHER.filter((pair) => pair.some((name) => names.has(name))).flat();
	const isGiven = (name: string) => names.has(name) || touched.includes(name);
	return Object.fromEntries(
		Object.entries(after).filter(([name, value]) => value !== null && isGiven(name)),
	);
}

/** The paragraphs of the texts that a document holds. */
function filledParagraphs({ stories }: OpenDocument): ParagraphBlock[] {
	return stories.filter((story) => !isBlank(story)).flatMap(paragraphsWithin);
}

/** Different settings, each kind once, those that set nothing left out. */
function differentSettings(all: readonly Arguments[]): Arguments[] {
	const found = new Map(all.map((settings) => [JSON.stringify(settings), settings]));
	return [...found.values()].filter((settings) => Object.keys(settings).length > 0);
}

/** The settings that a paragraph has beside those of its style and list. */
function ownSettings({ looks }: OpenDocument, block: ParagraphBlock): Arguments {
	const own = findChild(block.element, "w:pPr") ?? element("w:pPr");
	const styled = propertiesOf(withOnly(own, STYLE_AND_LIST));
	const before = settingsOf(readParagraphLook(looks.propertiesIn(block, styled)));
	return changedSettings(before, settingsOf(looks.paragraph(block).look));
}

/** The kinds of formatting set on the document's paragraphs beside their styles. */
export function usedParagraphFormats(document: OpenDocument): ChosenFormat[] {
	const all = filledParagraphs(document).map((block) => ownSettings(document, block));
	return differentSettings(all).map((paragraph) => ({ paragraph }));
}

/** The settings that a piece of text has beside those of its styles. */
function ownFont({ looks }: OpenDocument, block: ParagraphBlock, piece: LookedPiece): Arguments {
	const own = findChild(piece.run, "w:rPr");
	if (own === undefined) return {};
	const styled = looks.textIn(block, propertiesOf(withOnly(own, ["w:rStyle"])));
	return changedSettings(fontSettingsOf(styled), fontSettingsOf(piece.look));
}

/** The pieces of a paragraph's text, one for each run. */
function runsOf({ looks }: OpenDocument, block: ParagraphBlock): LookedPiece[] {
	const { pieces } = looks.paragraph(block);
	const runs = new Map<XmlElement | undefined, LookedPiece>(
		pieces.map((piece) => [piece.run, piece]),
	);
	return [...runs.values()];
}

/** The kinds of formatting set on the document's text beside its styles. */
export function usedFontFormats(document: OpenDocument): ChosenFormat[] {
	const all = filledParagraphs(document).flatMap((block) =>
		runsOf(document, block).map((piece) => ownFont(document, block, piece)),
	);
	return differentSettings(all).map((font) => ({ font }));
}

/** The levels of the lists that the document's paragraphs are put in beside their styles. */
export function usedListLevels(document: OpenDocument): ListLevel[] {
	const listed = filledParagraphs(document).filter(
		(block) => findChild(block.element, "w:pPr/w:numPr") !== undefined,
	);
	return [...new Set(listed.flatMap((block) => levelOf(document, block) ?? []))];
}
