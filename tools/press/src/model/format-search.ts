import type { ChosenFormat } from "./chosen-format.ts";
import type { OpenDocument } from "./open-document.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { type ParagraphSettings, settingsOf } from "./paragraph-settings.ts";
import type { Passage } from "./passages.ts";
import { type Properties, propertiesOf } from "./properties.ts";
import { remembered } from "./remembered.ts";
import { type RangeTest, type Search, stretchSearch } from "./search.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { TextLook } from "./text-look.ts";
import { partsOfRange, type TextPart } from "./text-parts.ts";
import { textSettings } from "./text-settings.ts";
import { findChild } from "./xml.ts";

/** How far apart two lengths in points may be that are shown as the same. */
const SAME_LENGTH = 0.05;

/** Text as a search looks at its formatting. */
interface FormattedText {
	/** Its own character properties. */
	readonly own: Properties;
	readonly look: TextLook;
	/** The name of its character style, or null. */
	readonly style: string | null;
}

/** Tells which text of a document has a format. */
interface FormatTest {
	fitsParagraph(block: ParagraphBlock): boolean;
	fitsText(block: ParagraphBlock, text: FormattedText): boolean;
}

function isSame(one: unknown, other: unknown): boolean {
	if (typeof one !== "number" || typeof other !== "number") return one === other;
	return Math.abs(one - other) < SAME_LENGTH;
}

/** Whether a paragraph's look has all the settings given. */
function hasSettings(look: ParagraphLook, given: Partial<ParagraphSettings>): boolean {
	const settings: Readonly<Record<string, unknown>> = { ...settingsOf(look) };
	return Object.entries(given).every(([name, value]) => isSame(settings[name], value));
}

function isHighlighted(shown: Properties): boolean {
	const colour = shown.get("w:highlight")?.attributes["w:val"] ?? "none";
	return colour !== "none";
}

function testFor({ looks }: OpenDocument, format: ChosenFormat): FormatTest {
	const { paragraph: given = {}, style, highlight } = format;
	const settings = textSettings(format.font ?? {}, looks.theme);
	const type = looks.styles.entries.find(({ name }) => name === style)?.type;
	const isOfText = type === "character";
	return {
		fitsParagraph(block) {
			const paragraph = looks.paragraph(block);
			const isInStyle = style === undefined || isOfText || paragraph.style === style;
			return isInStyle && hasSettings(paragraph.look, given);
		},
		fitsText(block, text) {
			if (isOfText && text.style !== style) return false;
			const around = { table: block.story.tableStyle, style: looks.paragraph(block).styleId };
			const shown = looks.styles.text(text.own, around);
			if (highlight !== undefined && isHighlighted(shown) !== highlight) return false;
			return settings.every((setting) => setting.fits(text.look, shown));
		},
	};
}

/** The mark of a paragraph as text. */
function markOf({ looks }: OpenDocument, block: ParagraphBlock): FormattedText {
	const own = propertiesOf(findChild(block.element, "w:pPr/w:rPr"));
	const style = looks.styles.nameOf(own.get("w:rStyle")?.attributes["w:val"]) ?? null;
	return { own, look: looks.paragraph(block).mark, style };
}

/** The pieces of a paragraph's text, each with whether it fits. */
function testedPieces({ looks }: OpenDocument, block: ParagraphBlock, test: FormatTest) {
	const pieces = looks.paragraph(block).pieces.filter(({ text }) => text !== "");
	return pieces.map(({ start, text, run, look, style }) => {
		const own = propertiesOf(findChild(run, "w:rPr"));
		const fits = test.fitsText(block, { own, look, style });
		return { start, end: start + text.length, fits };
	});
}

/** Whether all of a part of a paragraph fits. */
function fitsPart(
	document: OpenDocument,
	{ paragraph, from, to, mark }: TextPart,
	test: FormatTest,
): boolean {
	if (!test.fitsParagraph(paragraph)) return false;
	if (mark && from === to) return test.fitsText(paragraph, markOf(document, paragraph));
	const pieces = testedPieces(document, paragraph, test);
	return pieces.every(({ start, end, fits }) => fits || start >= to || end <= from);
}

/** Tells whether all the text of a range has a format. */
export function formatTest(format: ChosenFormat): RangeTest {
	const testOf = remembered((document: OpenDocument) => testFor(document, format));
	return (document, range) => {
		const test = testOf(document);
		return partsOfRange(document, range).every((part) => fitsPart(document, part, test));
	};
}

/** The stretches of a paragraph's text that fit, each as long as can be. */
function fittingStretches(document: OpenDocument, block: ParagraphBlock, test: FormatTest) {
	const stretches: { start: number; end: number }[] = [];
	if (!test.fitsParagraph(block)) return stretches;
	for (const { start, end, fits } of testedPieces(document, block, test)) {
		const last = stretches.at(-1);
		if (!fits) continue;
		if (last?.end === start) last.end = end;
		else stretches.push({ start, end });
	}
	return stretches;
}

/** Looks for any text that has a format, as far as it goes on in its paragraph. */
export function formatSearch(format: ChosenFormat): Search {
	const testOf = remembered((document: OpenDocument) => testFor(document, format));
	return stretchSearch((document: OpenDocument, { paragraphs, starts }: Passage) =>
		paragraphs.flatMap((block, at) => {
			const before = starts[at] ?? 0;
			return fittingStretches(document, block, testOf(document)).map(({ start, end }) => ({
				start: before + start,
				end: before + end,
			}));
		}),
	);
}
