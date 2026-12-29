import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, onCleanup } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import { blocksMoved } from "../../model/blocks-moved.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { dragInRows } from "../../model/drag-in-rows.ts";
import { BODY_TEXT, LAST_LEVEL, paragraphsLevelled } from "../../model/edit-headings.ts";
import type { Change } from "../../model/edit-text.ts";
import {
	EVERYTHING,
	foldAll,
	foldHeading,
	folds,
	hiddenBlocks,
	NOTHING,
	openingReach,
} from "../../model/folding.ts";
import {
	hasNoParagraph,
	selectedParagraphs,
	withParagraphsChanged,
} from "../../model/format-paragraphs.ts";
import { bodyHeadings, headingLevel, headingPart } from "../../model/headings.ts";
import { withLevelMoved } from "../../model/indents.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { levelArgument } from "../../model/level-argument.ts";
import { levelFolds } from "../../model/level-folds.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { newLevels } from "../../model/new-levels.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import {
	changeOutlineSettings,
	type OutlineSettings,
	outlineSettings,
	resetOutlineSettings,
} from "../../model/outline-settings.ts";
import { markerLeft } from "../../model/outlined-looks.ts";
import { pointSize } from "../../model/page-scale.ts";
import { isCell, lengthOf } from "../../model/places.ts";
import { leaveHidden } from "../../model/reveal-selection.ts";
import { rowsMoved } from "../../model/rows-moved.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { isReading, showView, view } from "../../model/view.ts";
import { type DropPlace, dropPlace } from "../../shared/drop-place.ts";
import { focusDocument } from "../../shared/focus-document.ts";
import { t } from "../../text.ts";

const CLOSE = "outline.close";
const PROMOTE = "outline.promote";
const DEMOTE = "outline.demote";
const SET_LEVEL = "outline.set-level";
const MOVE_UP = "outline.move-up";
const MOVE_DOWN = "outline.move-down";
const EXPAND = "outline.expand";
const COLLAPSE = "outline.collapse";
const SHOW_LEVEL = "outline.show-level";
const TEXT_FORMATTING = "outline.text-formatting";
const FIRST_LINE_ONLY = "outline.first-line-only";

/** Whether the document is worked on in Outline view. */
export function isOutlineShown(): boolean {
	return view() === "outline";
}

/** Starts a session whose Outline view shows all text as it is formatted. */
export function startOutline(): void {
	resetOutlineSettings();
}

// Levels

/** Applies a change as a step to undo, or nothing where there is none. */
function edit(name: string, change: Change | undefined, repeat: () => void): void {
	if (change !== undefined) applyEdit({ ...change, name, repeat });
}

/** Whether a paragraph is an item of a list and no heading, so that a new level is one of its list. */
function isListItem({ looks }: OpenDocument, paragraph: ParagraphBlock): boolean {
	const { list, look } = looks.paragraph(paragraph);
	return list !== undefined && look.outline === null;
}

/** The command that takes the selected paragraphs one level down, or with -1 up. */
function levelCommand(name: () => string, step: 1 | -1): Command {
	const run = () => {
		const document = currentDocument();
		const byKind = Map.groupBy(selectedParagraphs(), (each) => isListItem(document, each));
		const [items = [], paragraphs = []] = [byKind.get(true), byKind.get(false)];
		const listed = withParagraphsChanged(
			document,
			items,
			(own, { list }) => (list === undefined ? own : withLevelMoved(own, list, step)),
			(root) => root,
		);
		const levels = newLevels(document, { paragraphs, step, folded: hiddenBlocks(document) });
		const pack = paragraphsLevelled(openDocument(listed), levels);
		if (pack !== document.pack) edit(name(), { pack, selection: selection() }, run);
	};
	return { run, disabled: hasNoParagraph };
}

const setLevel: Command = {
	run(args) {
		const level = levelArgument(args, "body");
		const each = level === "body" ? BODY_TEXT : level;
		const levels = new Map(selectedParagraphs().map((block) => [block, each]));
		const pack = paragraphsLevelled(currentDocument(), levels);
		edit(t("outline.level"), { pack, selection: selection() }, () => setLevel.run(args));
	},
	disabled: hasNoParagraph,
};

// Moving

/** What moving the selection one step down, or with -1 up, makes of the document. */
function moved(step: 1 | -1): Change | undefined {
	const document = currentDocument();
	const selected = selection();
	if (selected.kind === "objects") return undefined;
	if (selected.kind === "cells") return rowsMoved(document, { selected, step });
	const { in: where } = selected;
	if (isCell(where)) return rowsMoved(document, { selected: { ...selected, in: where }, step });
	const folded = hiddenBlocks(document);
	return blocksMoved(document, { selected, paragraphs: selectedParagraphs(), step, folded });
}

function moveCommand(name: () => string, step: 1 | -1): Command {
	const run = () => edit(name(), moved(step), run);
	return { run, disabled: () => isReadOnly() || selection().kind === "objects" };
}

// Expanding and collapsing

/** The heading of the body that the cursor is in or the selection starts with. */
function cursorHeading(): ParagraphBlock | undefined {
	const [first] = selectedParagraphs();
	const document = currentDocument();
	const isHeading =
		first?.story === document.body && Number.isFinite(headingLevel(document, first));
	return isHeading ? first : undefined;
}

/** Whether some of what is under a heading is hidden by its being collapsed. */
function canExpand(heading: ParagraphBlock): boolean {
	const document = currentDocument();
	if (!folds().has(heading.element)) return false;
	const hidden = hiddenBlocks(document);
	return headingPart(document, heading).some((block) => hidden.has(block));
}

/** Whether something under a heading shows. */
function canCollapse(heading: ParagraphBlock): boolean {
	const document = currentDocument();
	const hidden = hiddenBlocks(document);
	const [, ...under] = headingPart(document, heading);
	return under.some((block) => !hidden.has(block));
}

/** Whether a command folds every heading, and not only the one at the cursor. */
function isForAll(args: Arguments = {}): boolean {
	return optionalFlag(args, "all") ?? false;
}

const expand: Command = {
	run(args) {
		const heading = cursorHeading();
		if (isForAll(args)) foldAll(new Map(), EVERYTHING);
		else if (heading !== undefined) foldHeading(heading, EVERYTHING);
	},
	disabled(args) {
		if (isReading()) return true;
		if (isForAll(args)) return folds().size === 0 && openingReach() === EVERYTHING;
		const heading = cursorHeading();
		return heading === undefined || !canExpand(heading);
	},
};

const collapse: Command = {
	run(args) {
		const heading = cursorHeading();
		const all = bodyHeadings(currentDocument()).map(({ paragraph }) => paragraph.element);
		if (isForAll(args)) foldAll(new Map(all.map((each) => [each, NOTHING])), openingReach());
		else if (heading !== undefined) foldHeading(heading, NOTHING);
		leaveHidden();
	},
	disabled(args) {
		if (isReading()) return true;
		if (isForAll(args)) return bodyHeadings(currentDocument()).length === 0;
		const heading = cursorHeading();
		return heading === undefined || !canCollapse(heading);
	},
};

const showLevel: Command = {
	run(args) {
		const level = levelArgument(args, "all");
		if (level === "all") foldAll(new Map(), EVERYTHING);
		else {
			const { folds: next, opening } = levelFolds(currentDocument(), level);
			foldAll(next, opening);
		}
		leaveHidden();
	},
	disabled: isReading,
};

// How Outline view shows the text

function settingCommand(setting: keyof OutlineSettings): Command {
	return {
		run(args) {
			const on = optionalFlag(args, "on") ?? !outlineSettings()[setting];
			changeOutlineSettings({ [setting]: on });
		},
		disabled: () => !isOutlineShown(),
	};
}

export const commands: Commands = {
	[CLOSE]: { run: () => showView("print-layout"), disabled: () => !isOutlineShown() },
	[PROMOTE]: levelCommand(() => t("outline.promote"), -1),
	[DEMOTE]: levelCommand(() => t("outline.demote"), 1),
	[SET_LEVEL]: setLevel,
	[MOVE_UP]: moveCommand(() => t("outline.move-up"), -1),
	[MOVE_DOWN]: moveCommand(() => t("outline.move-down"), 1),
	[EXPAND]: expand,
	[COLLAPSE]: collapse,
	[SHOW_LEVEL]: showLevel,
	[TEXT_FORMATTING]: settingCommand("textFormatting"),
	[FIRST_LINE_ONLY]: settingCommand("firstLineOnly"),
};

// The menus

/** The level that all selected paragraphs have, or undefined where they have several. */
function selectedLevel(): number | undefined {
	const { looks } = currentDocument();
	const levels = new Set(
		selectedParagraphs().map((block) => looks.paragraph(block).look.outline ?? BODY_TEXT),
	);
	const [level] = levels;
	return levels.size === 1 ? level : undefined;
}

/** Whether the headings are collapsed just as showing one level leaves them. */
function isShownDownTo(level: number): boolean {
	const { folds: wanted, opening } = levelFolds(currentDocument(), level);
	const now = folds();
	if (openingReach() !== opening || now.size !== wanted.size) return false;
	return [...wanted].every(([element, reach]) => now.get(element) === reach);
}

/** The level that Show Level reads as checked, if any. */
function shownLevel(): number | "all" | undefined {
	if (folds().size === 0 && openingReach() === EVERYTHING) return "all";
	return LEVELS.find(isShownDownTo);
}

const LEVELS: readonly number[] = Array.from({ length: LAST_LEVEL }, (_, index) => index + 1);

/** The items that give the selected paragraphs a level, by that. */
function levelItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	const own = selectedLevel();
	const item = (label: string, level: number | "body"): MenuAction => ({
		label,
		isChoice: true,
		checked: own === (level === "body" ? BODY_TEXT : level),
		disabled: state.disabled.includes(SET_LEVEL),
		run: () => void runCommand(session, SET_LEVEL, { level }),
	});
	return [
		...LEVELS.map((level) => item(t("outline.level-numbered", { level }), level)),
		item(t("outline.body-text"), "body"),
	];
}

/** The items that show the headings down to a level, which their keys run too. */
function showItems(session: HeadlessSession): MenuAction[] {
	const shown = shownLevel();
	const item = (label: string, level: number | "all", key: string): MenuAction => ({
		label,
		shortcuts: [`Alt+Shift+${key}`],
		isChoice: true,
		checked: shown === level,
		run: () => void runCommand(session, SHOW_LEVEL, { level }),
	});
	return [
		...LEVELS.map((level) => item(t("outline.level-numbered", { level }), level, `${level}`)),
		item(t("outline.all-levels"), "all", "A"),
	];
}

/** Expands the heading at the cursor or, where all under it shows, collapses it. */
function toggleAtCursor(session: HeadlessSession): void {
	const heading = cursorHeading();
	if (heading === undefined) return;
	void runCommand(session, canExpand(heading) ? EXPAND : COLLAPSE);
}

/** What a right-click on a heading offers, or nothing on other text. */
function headingItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	if (isReading() || cursorHeading() === undefined) return [];
	const { plain } = commandActions(session, state);
	const all = (command: string, label: string): MenuAction => ({
		label,
		disabled: commands[command]?.disabled?.({ all: true }),
		run: () => void runCommand(session, command, { all: true }),
	});
	const submenu = [
		plain(EXPAND, t("outline.expand-heading")),
		plain(COLLAPSE, t("outline.collapse-heading")),
		all(EXPAND, t("outline.expand-all")),
		all(COLLAPSE, t("outline.collapse-all")),
	];
	return [{ label: t("outline.heading-menu"), submenu }];
}

/** The items of the Outline menu, the actions of the keys and what a right-click on a heading offers, as the session's state has them now. */
export function outlineActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const levels = levelItems(session, state);
	const show = showItems(session);
	const setTo = (label: string, level: number | "body"): MenuAction => ({
		...plain(SET_LEVEL, label),
		run: () => void runCommand(session, SET_LEVEL, { level }),
	});
	const promote = plain(PROMOTE, t("outline.promote"), "Alt+Shift+ArrowLeft");
	const demote = plain(DEMOTE, t("outline.demote"), "Alt+Shift+ArrowRight");
	const up = plain(MOVE_UP, t("outline.move-up"), "Alt+Shift+ArrowUp");
	const down = plain(MOVE_DOWN, t("outline.move-down"), "Alt+Shift+ArrowDown");
	const expanding = plain(EXPAND, t("outline.expand"), "Alt+Shift+Plus");
	const { textFormatting, firstLineOnly } = outlineSettings();
	const formatting = {
		...plain(TEXT_FORMATTING, t("outline.text-formatting")),
		checked: textFormatting,
	};
	const firstLine = {
		...plain(FIRST_LINE_ONLY, t("outline.first-line-only"), "Alt+Shift+L"),
		checked: firstLineOnly,
	};
	const toggle: MenuAction = {
		label: t("outline.heading-menu"),
		shortcuts: ["Alt+Shift+="],
		run: () => toggleAtCursor(session),
	};
	const menu: MenuAction[] = [
		setTo(t("outline.promote-most"), 1),
		promote,
		{ label: t("outline.level"), submenu: levels },
		demote,
		setTo(t("outline.demote-most"), "body"),
		...[up, down, expanding, plain(COLLAPSE, t("outline.collapse"))],
		{ label: t("outline.show-level"), submenu: show },
		...[formatting, firstLine, plain(CLOSE, t("outline.close"))],
	];
	const inView = isOutlineShown() ? [firstLine] : [];
	const keys = { ...[promote, demote, up, down, expanding, toggle, ...show, ...inView] };
	return { menu, keys, context: () => headingItems(session, state) };
}

// The markers

/** A heading as its marker or triangle shows it. */
export interface MarkedHeading {
	/** Its number among the headings of the body, from 1. */
	readonly number: number;
	readonly paragraph: ParagraphBlock;
	readonly text: string;
	readonly hasUnder: boolean;
	/** Whether some of what is under it is hidden. */
	readonly isCollapsed: boolean;
}

/** Whether text, a table or a lower heading follows a heading. */
function hasUnder(paragraph: ParagraphBlock, level: number): boolean {
	const { blocks } = paragraph.story;
	const next = blocks[blocks.indexOf(paragraph) + 1];
	return next !== undefined && headingLevel(currentDocument(), next) > level;
}

/** The heading that a paragraph is, or undefined for body text. */
function markedHeading(paragraph: ParagraphBlock): MarkedHeading | undefined {
	const document = currentDocument();
	const index = bodyHeadings(document).findIndex((each) => each.paragraph === paragraph);
	const heading = bodyHeadings(document)[index];
	if (heading === undefined) return undefined;
	return {
		number: index + 1,
		paragraph,
		text: heading.text,
		hasUnder: hasUnder(paragraph, heading.level),
		isCollapsed: canExpand(paragraph),
	};
}

/** Whether a line is the first one of its paragraph. */
function isFirstLine({ box }: PlacedLine): boolean {
	return shownLayout().lines.get(box.block)?.[0]?.box === box;
}

/** What Outline view draws beside a line: the marker of its paragraph, and the ellipsis where only that line of it shows. */
interface LineMarker {
	readonly left: number;
	readonly heading: MarkedHeading | undefined;
	readonly isCut: boolean;
}

/** What Outline view draws beside a line, or undefined for a line that does not start a paragraph of the body and in other views. */
export function markerOf(placed: PlacedLine): LineMarker | undefined {
	const { block, line } = placed.box;
	if (!isOutlineShown() || !isFirstLine(placed)) return undefined;
	const left = markerLeft(currentDocument(), block);
	if (left === undefined) return undefined;
	const heading = markedHeading(block);
	const isShort = outlineSettings().firstLineOnly && heading === undefined;
	return { left, heading, isCut: isShort && line.end < lengthOf(block) };
}

/** What a marker or a triangle is called. */
export function headingName({ text }: MarkedHeading): string {
	return t("outline.toggle", { heading: text });
}

/** Expands a heading or, where all under it shows, collapses it, the cursor going to its start. */
export async function toggleHeading(
	session: HeadlessSession,
	{ paragraph, isCollapsed }: MarkedHeading,
): Promise<void> {
	focusDocument();
	await runCommand(session, "text.place", { paragraph: paragraph.number, offset: 0 });
	await runCommand(session, isCollapsed ? EXPAND : COLLAPSE);
}

/** Where a heading that is dragged by its marker would be dropped, or null while none is. */
const [dropMark, setDropMark] = createSignal<DropPlace | null>(null);

/** The side of a heading that one being dragged would be dropped at, if any. */
export function dropSide(number: number): DropPlace["where"] | undefined {
	const mark = dropMark();
	return mark?.to === number ? mark.where : undefined;
}

/** The markers of headings that are drawn, and the numbers of those. */
function drawnMarkers() {
	const elements = [...document.querySelectorAll<HTMLElement>("[data-outline-heading]")];
	return { elements, numbers: elements.map((each) => Number(each.dataset.outlineHeading)) };
}

/** Selects a heading with all that is under it. */
export function selectHeading(session: HeadlessSession, heading: number): void {
	focusDocument();
	void runCommand(session, "outline.select-heading", { heading });
}

/** Follows the pointer from a press on a marker: it selects the heading with what is under it, or once it moves drags them to another place. */
export function followMarker(session: HeadlessSession) {
	const drag = dragInRows<number>({
		elements: () => drawnMarkers().elements,
		itemAt: (index) => drawnMarkers().numbers[index],
		onClick: (heading) => selectHeading(session, heading),
		onDrop(heading, gap) {
			const place = dropPlace(drawnMarkers().numbers, gap);
			if (place !== undefined)
				void runCommand(session, "outline.move-heading", { heading, ...place });
		},
	});
	createEffect(() => {
		const gap = drag.gap();
		if (gap === undefined) return;
		setDropMark(dropPlace(drawnMarkers().numbers, gap) ?? null);
		onCleanup(() => setDropMark(null));
	});
	return drag;
}

// The triangles

/** How far left of its heading a triangle stands, in points. */
const TRIANGLE_ROOM = 16;

/** A heading of a page with the triangle beside it, in points from the page's corner. */
export interface Triangle {
	readonly heading: MarkedHeading;
	readonly left: number;
	readonly top: number;
	/** The height of the heading's first line. */
	readonly height: number;
	readonly bottom: number;
	readonly right: number;
}

function triangleOf(placed: PlacedLine): Triangle | undefined {
	const { box, left, top } = placed;
	const heading = isFirstLine(placed) ? markedHeading(box.block) : undefined;
	if (heading === undefined || !(heading.hasUnder || heading.isCollapsed)) return undefined;
	const start = left + Math.min(box.line.left, box.label?.left ?? box.line.left);
	const last = shownLayout()
		.lines.get(box.block)
		?.findLast(({ page }) => page === placed.page);
	return {
		heading,
		left: start - TRIANGLE_ROOM,
		top,
		height: box.line.height,
		bottom: last === undefined ? top : last.top + last.box.line.height,
		right: left + box.columnWidth,
	};
}

/** The headings of a page that have a triangle: each with something under it. Outline view has its markers instead, and Read Mode neither. */
export function trianglesOn(page: number): Triangle[] {
	if (isOutlineShown() || isReading()) return [];
	const lines = shownLayout().pages[page]?.body.lines ?? [];
	return lines.flatMap((placed) => triangleOf(placed) ?? []);
}

/** Where the pointer is on a page, in CSS pixels from the page's corner. */
export type PointerPlace = Readonly<Record<"x" | "y", number>>;

/** Whether the triangle of a heading shows: while that is collapsed, or the pointer is on it. */
export function isTriangleShown(
	{ heading, left, right, top, bottom }: Triangle,
	pointer: PointerPlace | undefined,
): boolean {
	if (heading.isCollapsed) return true;
	if (pointer === undefined) return false;
	const { x, y } = { x: pointer.x / pointSize(), y: pointer.y / pointSize() };
	return x >= left && x <= right && y >= top && y <= bottom;
}
