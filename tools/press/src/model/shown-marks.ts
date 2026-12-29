import { formattingMarks } from "./formatting-marks.ts";
import { option } from "./options.ts";

/** The formatting marks that a layout has room for: hidden text, and optional hyphens as wide as their mark. */
export interface MarkRoom {
	readonly hidden: boolean;
	readonly hyphens: boolean;
}

/** The layout of a page as it prints, without formatting marks. */
export const NO_MARKS: MarkRoom = { hidden: false, hyphens: false };

/** The options that show a formatting mark while the others are off. */
const MARK_OPTIONS = {
	tabs: "showTabs",
	spaces: "showSpaces",
	paragraphs: "showParagraphMarks",
	hidden: "showHiddenText",
	hyphens: "showOptionalHyphens",
} as const;

export type MarkKind = keyof typeof MARK_OPTIONS;

/** Whether the pages show a kind of formatting mark now. */
export function isMarkShown(kind: MarkKind): boolean {
	return formattingMarks() || option(MARK_OPTIONS[kind]);
}

/** Whether the pages show formatting marks of any kind now. */
export function areMarksShown(): boolean {
	return Object.values(MARK_OPTIONS).some(option) || formattingMarks();
}

/** The formatting marks that the pages have room for now. */
export function shownMarkRoom(): MarkRoom {
	return { hidden: isMarkShown("hidden"), hyphens: isMarkShown("hyphens") };
}

/** Whether two layouts have room for the same formatting marks. */
export function isSameRoom(one: MarkRoom, other: MarkRoom): boolean {
	return one.hidden === other.hidden && one.hyphens === other.hyphens;
}
