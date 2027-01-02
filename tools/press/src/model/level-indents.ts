import { withIndent } from "./indents.ts";
import type { ListLevel } from "./numbering.ts";
import { readParagraphLook, writtenIndent } from "./paragraph-look.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { twipsOf } from "./units.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** What comes between a label and the text, and what w:suff writes for each. */
const WRITTEN_SUFFIXES = { "Tab character": "tab", Space: "space", Nothing: "nothing" } as const;

export type Suffix = keyof typeof WRITTEN_SUFFIXES;

export const SUFFIXES = Object.keys(WRITTEN_SUFFIXES) as Suffix[];

/** The tab stop of a level that has none. */
export const NO_STOP = "off";

/** Where the labels and the text of a list's level sit, in points from the margin. */
export interface LevelIndents {
	readonly numberPosition: number;
	readonly textIndent: number;
	readonly followNumberWith: Suffix;
	/** The tab stop after the label. */
	readonly tabStop: number | typeof NO_STOP;
}

/** Where the labels and the text of a level sit. */
export function levelIndents({ paragraph, suffix }: ListLevel): LevelIndents {
	const look = readParagraphLook(paragraph);
	const indent = writtenIndent(look);
	return {
		numberPosition: indent.left + indent.firstLine,
		textIndent: indent.left,
		followNumberWith: SUFFIXES.find((each) => WRITTEN_SUFFIXES[each] === suffix) ?? "Tab character",
		tabStop: look.tabs[0]?.position ?? NO_STOP,
	};
}

/** The paragraph properties of a level with the tab stop after its label, or without one. */
function withStop(own: XmlElement, stop: LevelIndents["tabStop"]): XmlElement {
	if (stop === NO_STOP) return withoutProperties(own, "w:tabs");
	const tab = element("w:tab", { "w:val": "num", "w:pos": twipsOf(stop) });
	return withProperty(own, element("w:tabs", {}, [tab]));
}

/** A level, a w:lvl, whose labels and text sit elsewhere. */
export function withLevelIndents(level: XmlElement, indents: LevelIndents): XmlElement {
	const { numberPosition, textIndent, followNumberWith, tabStop } = indents;
	const own = findChild(level, "w:pPr") ?? element("w:pPr");
	const indent = { left: textIndent, firstLine: numberPosition - textIndent };
	const suffix = element("w:suff", { "w:val": WRITTEN_SUFFIXES[followNumberWith] });
	return [suffix, withStop(withIndent(own, indent), tabStop)].reduce(withProperty, level);
}
