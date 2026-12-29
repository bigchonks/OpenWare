import type { PressRange } from "@openware/tool-sdk/headless";
import { availableStyles, withStyle } from "./apply-style.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import type { ChosenFormat } from "./chosen-format.ts";
import { withParagraphsChanged } from "./format-paragraphs.ts";
import { formatChanges } from "./format-text.ts";
import { givenChange, readyFor } from "./given-paragraph.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { withProperty } from "./properties.ts";
import type { FormatChange } from "./text-formatting.ts";
import { partsOfRange, type TextPart } from "./text-parts.ts";
import { textSettings, withTextSettings } from "./text-settings.ts";
import { element } from "./xml.ts";

/** One step of giving text a format. */
type FormatStep = (
	document: OpenDocument,
	parts: readonly TextPart[],
	format: ChosenFormat,
) => OfficePackage;

const giveStyle: FormatStep = (document, parts, { style }) => {
	const wanted = availableStyles(document).find(({ name }) => name === style);
	return wanted === undefined ? document.pack : withStyle(document, parts, wanted);
};

const giveParagraph: FormatStep = (document, parts, { paragraph }) => {
	if (paragraph === undefined) return document.pack;
	const blocks = [...new Set(parts.map((part) => part.paragraph))];
	return withParagraphsChanged(
		document,
		blocks,
		givenChange(document, paragraph),
		readyFor(paragraph),
	);
};

const giveFont: FormatStep = (document, parts, { font = {}, highlight }) => {
	const settings = textSettings(font, document.looks.theme);
	const change: FormatChange = (formatting) => {
		const own = withTextSettings(settings, formatting);
		if (highlight === undefined) return own;
		return withProperty(own, element("w:highlight", { "w:val": highlight ? "yellow" : "none" }));
	};
	return changeParagraphs(document, formatChanges(document, parts, change));
};

/** The document with ranges of its text in a format. Its text and so its places stay the same. */
export function withFormat(
	document: OpenDocument,
	ranges: readonly PressRange[],
	format: ChosenFormat,
): OpenDocument {
	return [giveStyle, giveParagraph, giveFont].reduce((before, give) => {
		const parts = ranges.flatMap((range) => partsOfRange(before, range));
		return openDocument(give(before, parts, format));
	}, document);
}
