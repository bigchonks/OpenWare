import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { optionalFlag } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { currentDocument, selection } from "../../model/document.ts";
import { holdsObject } from "../../model/drawing.ts";
import { formattingMarks, setFormattingMarks } from "../../model/formatting-marks.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { type Line, markAfter } from "../../model/lines.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { AnchoredDrawing } from "../../model/open-document.ts";
import { option } from "../../model/options.ts";
import { isCell } from "../../model/places.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { areMarksShown, isMarkShown } from "../../model/shown-marks.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { view } from "../../model/view.ts";
import { t } from "../../text.ts";
import { type CharacterMark, characterMarks } from "./logic/character-marks.ts";

export const commands: Commands = {
	"view.formatting-marks": {
		run(args) {
			setFormattingMarks(optionalFlag(args, "on") ?? !formattingMarks());
		},
		pressed: () => (formattingMarks() ? t("marks.show") : undefined),
	},
};

/** The action of the Paragraph toolbar, the Format menu and the keys, as the session's state has it now. */
export function formattingMarksAction(session: HeadlessSession, state: CommandState): MenuAction {
	const { toggle } = commandActions(session, state);
	return toggle("view.formatting-marks", t("marks.show"), "Ctrl+Shift+8");
}

/** A part of a line, in points from the left edge of its column. */
interface Span {
	readonly left: number;
	readonly width: number;
}

/** The mark of a break that starts a page, a column or a section, drawn across the rest of its line. */
interface BreakMark extends Span {
	readonly name: string;
	readonly isSection: boolean;
}

/** The marks of one line of text. */
interface MarkedLine {
	readonly characters: readonly CharacterMark[];
	/** Where its hidden text stands. */
	readonly hidden: readonly Span[];
	readonly breaks: readonly BreakMark[];
	/** Whether a floating object is anchored to the paragraph that it starts. */
	readonly hasAnchor: boolean;
}

/** The least width a break is drawn in, past the column's edge where the text leaves less: room for the name of a page or column break. */
const LEAST_BREAK = 72;

/** The width of a paragraph's mark in sizes of its text. */
const END_WIDTH = 0.6;

/** The rest of a column after a line and a mark `taken` wide that follows it. */
function restOfColumn(line: Line, taken: number, columnWidth: number): Span {
	const room = line.isRightToLeft ? line.left : columnWidth - line.left - line.width;
	const width = Math.max(LEAST_BREAK, room - taken);
	const after = markAfter(line, taken);
	return { left: line.isRightToLeft ? after - width : after + taken, width };
}

/** The page or column break that ends a line, or undefined for a line that ends otherwise. */
function lineBreak(line: Line, columnWidth: number): BreakMark | undefined {
	if (line.ended !== "page" && line.ended !== "column") return undefined;
	return {
		...restOfColumn(line, 0, columnWidth),
		name: line.ended === "page" ? t("marks.page-break") : t("marks.column-break"),
		isSection: false,
	};
}

/** The name of a section break by how the section after it starts. */
function sectionBreakName(start: string): string {
	switch (start) {
		case "continuous":
			return t("marks.section-continuous");
		case "evenPage":
			return t("marks.section-even-page");
		case "oddPage":
			return t("marks.section-odd-page");
		case "nextColumn":
			return t("marks.section-next-column");
		default:
			return t("marks.section-next-page");
	}
}

/** The name of the section break that a paragraph's end holds, or undefined when it holds none. */
function sectionBreakAt({ story, number }: ParagraphBlock): string | undefined {
	if (story.where !== null) return undefined;
	const { sections } = currentDocument();
	const at = sections.findIndex(({ last }) => last === number);
	const next = at < 0 ? undefined : sections[at + 1];
	return next && sectionBreakName(next.start);
}

/** The mark of a paragraph's end, or of its cell's end after the last paragraph there. */
function endMark(block: ParagraphBlock, line: Line, taken: number): CharacterMark {
	const { story } = block;
	const endsCell = isCell(story.where) && story.blocks.at(-1) === block;
	const { size } = shownLayout().document.looks.paragraph(block).mark;
	const width = size * END_WIDTH;
	const left = line.isRightToLeft ? markAfter(line, width) - taken : markAfter(line, width) + taken;
	return { symbol: endsCell ? "¤" : "¶", left, width, size, shift: 0 };
}

/** The marks that a paragraph's last line ends with, after a break `taken` wide. */
function endMarks(block: ParagraphBlock, line: Line, taken: number, columnWidth: number) {
	const mark = endMark(block, line, taken);
	const name = sectionBreakAt(block);
	const rest = restOfColumn(line, taken + mark.width, columnWidth);
	return { mark, section: name === undefined ? [] : [{ ...rest, name, isSection: true }] };
}

/** Whether a floating object shows its anchor: all do with the formatting marks, and otherwise a selected one where the options have it do so. */
function showsAnchor({ drawing }: AnchoredDrawing): boolean {
	if (drawing.wrapping === "in-line") return false;
	if (formattingMarks()) return true;
	const selected = selection();
	if (selected.kind !== "objects" || !option("showObjectAnchors")) return false;
	return selected.names.some((name) => holdsObject(drawing, name));
}

/** Whether a paragraph has the anchor of a floating object that shows it. */
function hasShownAnchor(block: ParagraphBlock): boolean {
	return currentDocument().drawings.some(
		(anchored) => anchored.paragraph === block && showsAnchor(anchored),
	);
}

/** Whether a line may show a mark now: in Draft the breaks always do. */
export function mayShowMarks({ box }: PlacedLine): boolean {
	return areMarksShown() || view() === "draft" || hasShownAnchor(box.block);
}

/** The mark of a paragraph's end where such marks show. */
function shownEnding(end: ReturnType<typeof endMarks> | undefined): CharacterMark[] {
	return end !== undefined && isMarkShown("paragraphs") ? [end.mark] : [];
}

/** The breaks in a line, which show with all the marks and in Draft: its own and that of a section. */
function shownBreaks(
	own: BreakMark | undefined,
	end: ReturnType<typeof endMarks> | undefined,
): BreakMark[] {
	if (!formattingMarks() && view() !== "draft") return [];
	return [...(own === undefined ? [] : [own]), ...(end?.section ?? [])];
}

/** The formatting marks of a line of text that show now. */
export function marksOfLine({ box }: PlacedLine): MarkedLine {
	const { block, line, columnWidth } = box;
	const lines = shownLayout().lines.get(block) ?? [];
	const ownBreak = lineBreak(line, columnWidth);
	const isLast = lines.at(-1)?.box.line === line;
	const end = isLast ? endMarks(block, line, ownBreak?.width ?? 0, columnWidth) : undefined;
	return {
		characters: [...characterMarks(line.segments, isMarkShown), ...shownEnding(end)],
		hidden: isMarkShown("hidden") ? line.segments.filter(({ look }) => look.hidden) : [],
		breaks: shownBreaks(ownBreak, end),
		hasAnchor: lines[0]?.box.line === line && hasShownAnchor(block),
	};
}
