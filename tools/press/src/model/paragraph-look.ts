import type { PressParagraph } from "@openware/tool-sdk/headless";
import { directionOf, turnedAlignment, turnedIndent } from "./paragraph-direction.ts";
import { readTabStops, type TabStop } from "./paragraph-tabs.ts";
import { isOn, type Properties } from "./properties.ts";
import { BODY_LEVEL } from "./style-catalog.ts";
import { pointsFromTwips } from "./units.ts";
import { numberAttribute, type XmlElement } from "./xml.ts";

/** How a paragraph looks: what the state tells of it, and what else placing it takes. Its alignment and indents are those that are drawn. */
export interface ParagraphLook
	extends Pick<PressParagraph, "align" | "direction" | "indent" | "spacing"> {
	readonly tabs: readonly TabStop[];
	readonly pageBreakBefore: boolean;
	readonly keepNext: boolean;
	readonly keepLines: boolean;
	readonly widowControl: boolean;
	/** No space between it and a neighbour of the same style. */
	readonly contextualSpacing: boolean;
	/** Its outline level as a heading, from 1 to 9, or null for body text. */
	readonly outline: number | null;
	/** Whether what is under it as a heading is hidden when the document opens. */
	readonly collapsed: boolean;
	/** Whether its left and right indents are the inside and outside ones of facing pages. */
	readonly mirrorIndents: boolean;
	/** Whether the numbers of lines pass its lines over. */
	readonly suppressLineNumbers: boolean;
	/** Whether its words stay whole where hyphenation is automatic. */
	readonly dontHyphenate: boolean;
	/** w:textboxTightWrap's w:val: which of its lines tight text around its text box follows. */
	readonly tightWrap: string;
}

const ALIGNMENTS: Readonly<Record<string, PressParagraph["align"]>> = {
	center: "centre",
	right: "right",
	end: "right",
	both: "justified",
	distribute: "distributed",
};

function twips(holder: XmlElement | undefined, ...names: readonly string[]): number {
	const name = names.find((each) => holder?.attributes[each] !== undefined);
	return name === undefined ? 0 : pointsFromTwips(numberAttribute(holder, name, 0));
}

function lineSpacing(spacing: XmlElement | undefined): PressParagraph["spacing"]["line"] {
	const written = numberAttribute(spacing, "w:line", 240);
	const rule = spacing?.attributes["w:lineRule"] ?? "auto";
	if (rule === "auto") return { rule: "multiple", value: written / 240 };
	return { rule: rule === "exact" ? "exactly" : "at-least", value: pointsFromTwips(written) };
}

/** The space before or after, which the spacing web pages have may set in place of a length. */
function spaceBeside(spacing: XmlElement | undefined, side: "before" | "after"): number {
	const automatic = spacing?.attributes[`w:${side}Autospacing`];
	return automatic === "1" || automatic === "true" ? 14 : twips(spacing, `w:${side}`);
}

function outlineOf(level: XmlElement | undefined): number | null {
	const written = numberAttribute(level, "w:val", BODY_LEVEL);
	return written >= 0 && written < BODY_LEVEL ? Math.floor(written) + 1 : null;
}

/** The indents of a paragraph as a file has them: left is the side that it starts at, which the first line counts from too. */
export function writtenIndent({
	indent,
	direction,
}: Pick<ParagraphLook, "indent" | "direction">): ParagraphLook["indent"] {
	return turnedIndent(indent, direction);
}

/** How a paragraph with the paragraph properties in force looks. */
export function readParagraphLook(properties: Properties): ParagraphLook {
	const indent = properties.get("w:ind");
	const spacing = properties.get("w:spacing");
	const direction = directionOf(properties);
	const align = ALIGNMENTS[properties.get("w:jc")?.attributes["w:val"] ?? ""] ?? "left";
	const sides = {
		left: twips(indent, "w:left", "w:start"),
		right: twips(indent, "w:right", "w:end"),
		firstLine: twips(indent, "w:firstLine") - twips(indent, "w:hanging"),
	};
	return {
		direction,
		align: turnedAlignment(align, direction),
		indent: turnedIndent(sides, direction),
		spacing: {
			before: spaceBeside(spacing, "before"),
			after: spaceBeside(spacing, "after"),
			line: lineSpacing(spacing),
		},
		tabs: readTabStops(properties.get("w:tabs")),
		pageBreakBefore: isOn(properties.get("w:pageBreakBefore")),
		keepNext: isOn(properties.get("w:keepNext")),
		keepLines: isOn(properties.get("w:keepLines")),
		widowControl: !properties.has("w:widowControl") || isOn(properties.get("w:widowControl")),
		contextualSpacing: isOn(properties.get("w:contextualSpacing")),
		outline: outlineOf(properties.get("w:outlineLvl")),
		collapsed: isOn(properties.get("w15:collapsed")),
		mirrorIndents: isOn(properties.get("w:mirrorIndents")),
		suppressLineNumbers: isOn(properties.get("w:suppressLineNumbers")),
		dontHyphenate: isOn(properties.get("w:suppressAutoHyphens")),
		tightWrap: properties.get("w:textboxTightWrap")?.attributes["w:val"] ?? "none",
	};
}
