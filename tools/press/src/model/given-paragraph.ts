import type { Arguments } from "./command.ts";
import { objectNamed } from "./delete-objects.ts";
import type { OwnChange } from "./format-paragraphs.ts";
import type { OpenDocument } from "./open-document.ts";
import { type GivenSettings, givenSettings } from "./paragraph-arguments.ts";
import { readParagraphLook } from "./paragraph-look.ts";
import {
	type ParagraphSettings,
	settingsOf,
	withSettings,
	withTyped,
} from "./paragraph-settings.ts";
import type { ParagraphBlock } from "./stories.ts";
import { WORD_2012, withIgnorable } from "./with-ignorable.ts";
import type { XmlElement } from "./xml.ts";

/** The built-in heading styles, which set the outline level themselves. */
const HEADING_STYLE = /^Heading [1-9]$/;

const BODY_TEXT = "Body Text";

/** The settings of a paragraph without any formatting. */
export const PLAIN_SETTINGS = settingsOf(readParagraphLook(new Map()));

/** The settings that arguments of the Paragraph dialog give, whichever paragraphs they are for. Throws for a value that a setting cannot have. */
export function settingsGiven(args: Arguments): GivenSettings {
	return givenSettings(args, PLAIN_SETTINGS);
}

/** Whether a paragraph is in a heading style, so that its outline level is not its own to set. */
export function isInHeadingStyle(style: string): boolean {
	return HEADING_STYLE.test(style);
}

/** Whether tight text around it can follow a paragraph's lines: in a text box without fill and outline. */
export function canWrapTight(
	document: OpenDocument,
	{ story: { where } }: ParagraphBlock,
): boolean {
	if (where === null || !("object" in where)) return false;
	const box = objectNamed(document, where.object)?.drawing;
	return box?.fill.kind === "none" && box.line.kind === "none";
}

/** What giving paragraphs settings makes of each one's own properties. It leaves out those that a paragraph cannot take: an outline level where its style sets that, collapsing without one, and a tight wrap outside a clear text box. */
export function givenChange(document: OpenDocument, given: GivenSettings): OwnChange {
	return (own, { look, style }, block) => {
		const before = settingsOf(look);
		const typed = withTyped(before, given);
		const outlineLevel = isInHeadingStyle(style) ? before.outlineLevel : typed.outlineLevel;
		const after: ParagraphSettings = {
			...typed,
			outlineLevel,
			collapsed: outlineLevel === BODY_TEXT ? before.collapsed : typed.collapsed,
			tightWrap: canWrapTight(document, block) ? typed.tightWrap : before.tightWrap,
		};
		return withSettings(own, before, after, look.direction);
	};
}

/** The root of a part with the prefix that a collapsed heading is written with, where one is. */
export function readyFor({ collapsed }: GivenSettings): (root: XmlElement) => XmlElement {
	return (root) => (collapsed === undefined ? root : withIgnorable(root, "w15", WORD_2012));
}
