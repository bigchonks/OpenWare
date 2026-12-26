import { withFormat } from "./apply-format.ts";
import { type ChosenFormat, chosenFormats, isPlain } from "./chosen-format.ts";
import { copied } from "./copied.ts";
import { COLUMN_BREAK, cleanText } from "./edit-inline.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { type Replacement, replaceRanges } from "./replace-ranges.ts";
import type { Match } from "./search.ts";
import { ENDNOTE_MARK, FOOTNOTE_MARK, GRAPHIC, SECTION_BREAK } from "./search-codes.ts";
import { searchOptions } from "./search-options.ts";
import { replacementFor } from "./search-pattern.ts";

/** Finds what a match holds that no text can be put in for. */
const OBJECTS = new RegExp(`[${FOOTNOTE_MARK}${ENDNOTE_MARK}${GRAPHIC}]`, "g");
/** Finds the code for the text that was found where it stands alone, with what is before and after it. */
const AROUND_FOUND = /^((?:[^^]|\^[^&])*)\^&((?:[^^]|\^[^&])*)$/s;

/** Text without what a file cannot hold, but with the column breaks that codes put in. */
function writable(text: string): string {
	return text.split(COLUMN_BREAK).map(cleanText).join(COLUMN_BREAK);
}

/** The text that a match read as the text that it is. */
function plainText(text: string): string {
	return text.replace(OBJECTS, "").replaceAll(SECTION_BREAK, "\n");
}

/** The text that `replaceWith` puts in the place of a match. */
function newText({ text, groups }: Match, replaceWith: string): string {
	const found = {
		text: plainText(text),
		groups: groups.map(plainText),
		copied: copied()?.text ?? "",
	};
	return writable(replacementFor(replaceWith, found, searchOptions()));
}

/** What replacing a match puts around it, where it holds objects or notes that the replacement keeps with the text found. */
function textsAround(match: Match, replaceWith: string): [string, string] | undefined {
	const around = AROUND_FOUND.exec(replaceWith);
	if (around === null || match.text.search(OBJECTS) < 0) return undefined;
	const [, before = "", after = ""] = around;
	return [newText(match, before), newText(match, after)];
}

function replacementsOf(match: Match, replaceWith: string): Replacement[] {
	const { range } = match;
	const around = textsAround(match, replaceWith);
	if (around === undefined) return [{ range, text: newText(match, replaceWith) }];
	const [before, after] = around;
	return [
		{ range: { ...range, to: range.paragraph, end: range.start }, text: before },
		{ range: { ...range, paragraph: range.to, start: range.end }, text: after },
	].filter(({ text }) => text !== "");
}

/** Whether replacing with a text and a format only formats what is found. */
function isFormatOnly(replaceWith: string, format: ChosenFormat): boolean {
	return replaceWith === "" && !isPlain(format);
}

/** The document's package with matches replaced, given in reading order, and in the formatting chosen for that. */
export function replaceMatches(
	document: OpenDocument,
	matches: readonly Match[],
	replaceWith: string,
): OfficePackage {
	const { replace: format } = chosenFormats();
	const ranges = matches.map(({ range }) => range);
	const formatted = isPlain(format) ? document : withFormat(document, ranges, format);
	if (isFormatOnly(replaceWith, format)) return formatted.pack;
	return replaceRanges(
		formatted,
		matches.flatMap((match) => replacementsOf(match, replaceWith)),
	);
}

/** How long the text is that stands in the place of a match once it is replaced. */
export function replacedLength(match: Match, replaceWith: string): number {
	if (isFormatOnly(replaceWith, chosenFormats().replace)) return match.text.length;
	const around = textsAround(match, replaceWith);
	if (around === undefined) return newText(match, replaceWith).length;
	return match.text.length + around.join("").length;
}
