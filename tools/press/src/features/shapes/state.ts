import type { HeadlessSession, PressIn } from "@openware/tool-sdk/headless";
import { flag, optionalText, pointsBetween, wholeNumber } from "../../model/arguments.ts";
import {
	chooseShape,
	chosenShape,
	recentShapes,
	spendChosenShape,
} from "../../model/chosen-shape.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { type Drawing, holdsObject } from "../../model/drawing.ts";
import type { DrawnFrame } from "../../model/drawn-shape.ts";
import { editedHeader } from "../../model/edited-header.ts";
import { insertShape } from "../../model/insert-shape.ts";
import type { LaidPage, Layout } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { notePlace } from "../../model/note-place.ts";
import { cursorPlace } from "../../model/selection.ts";
import {
	GALLERY,
	galleryName,
	galleryShape,
	type ShapeId,
	shapeNamed,
} from "../../model/shape-gallery.ts";
import { shapeIcon } from "../../model/shape-icon.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { currentLayout, selectedPage } from "../../model/state.ts";
import { showView, view } from "../../model/view.ts";
import { t } from "../../text.ts";
import { drawnFrame } from "./logic/drawn-frame.ts";

const CHOOSE = "shape.choose";
const DRAW = "shape.draw";

/** The side of the shape that a click draws, and the length of the line, in points. */
const CLICK_SIZE = 72;

/** How far outside a page a shape may be drawn, in points: as far as the largest page is wide. */
export const OUTSIDE = 1584;

const STRAIGHT: ReadonlySet<string> = new Set(["line", "straightConnector1"]);

/** A point on a page, in points from its top-left corner. */
export interface Point {
	readonly x: number;
	readonly y: number;
}

/** Whether no shape can be drawn: while the document is only looked at, and in a note. */
export function takesNoShape(): boolean {
	return isReadOnly() || notePlace(cursorPlace(selection())?.in ?? null) !== undefined;
}

/** The shape that the `shape` argument names, or undefined when it is left out. Throws when the gallery does not hold it. */
function givenShape(args: Arguments): ShapeId | undefined {
	const name = optionalText(args, "shape");
	if (name === undefined) return undefined;
	const id = shapeNamed(name);
	if (id === undefined) throw new Error(t("problem.no-shape", { name }));
	return id;
}

/** The pages that shapes are drawn on: those shown, or for Draft, which shows no floating objects, those of Print Layout. */
function drawingLayout(): Layout {
	return view() === "draft" ? currentLayout() : shownLayout();
}

function leaveDraft(): void {
	if (view() === "draft") showView("print-layout");
}

function choose(args: Arguments): void {
	const id = givenShape(args);
	if (id === undefined) throw new Error(t("problem.text", { name: "shape" }));
	const isLocked = flag(args, "lock");
	leaveDraft();
	chooseShape({ id, isLocked });
}

/** The page that the `page` argument counts from 1, or the cursor's when it is left out. */
function givenPage(args: Arguments): LaidPage {
	const layout = drawingLayout();
	const number =
		args.page === undefined ? selectedPage(layout, selection()) : wholeNumber(args, "page");
	const page = layout.pages[number - 1];
	if (page === undefined) throw new Error(t("problem.no-page", { number }));
	return page;
}

/** The point of a page that two arguments give. */
function pointOf(args: Arguments, [across, down]: [string, string], page: LaidPage): Point {
	const within = (side: number) => ({ least: -OUTSIDE, most: Math.ceil(side) + OUTSIDE });
	return {
		x: pointsBetween(args, across, within(page.width)),
		y: pointsBetween(args, down, within(page.height)),
	};
}

/** Where a drag ended, or undefined for a click. */
function dragEnd(args: Arguments, from: Point, page: LaidPage): Point | undefined {
	if (args.toX === undefined && args.toY === undefined) return undefined;
	const to = pointOf(args, ["toX", "toY"], page);
	return to.x === from.x && to.y === from.y ? undefined : to;
}

/** The keys that change what a drag draws. */
interface HeldKeys {
	readonly shift: boolean;
	readonly ctrl: boolean;
}

/** The frame that a drag draws a shape in, with Shift and Ctrl as they are held. */
export function draggedFrame(id: ShapeId, from: Point, to: Point, held: HeldKeys): DrawnFrame {
	const isLine = galleryShape(id).arrows !== undefined;
	return drawnFrame({ from, to, isLine, keepsShape: held.shift, fromCentre: held.ctrl });
}

/** The frame that a click draws a shape in, from the click right and down. */
function clickedFrame(id: ShapeId, from: Point): DrawnFrame {
	const height = STRAIGHT.has(galleryShape(id).preset) ? 0 : CLICK_SIZE;
	const to = { x: from.x + CLICK_SIZE, y: from.y + height };
	return draggedFrame(id, from, to, { shift: false, ctrl: false });
}

/** Where a shape is drawn, with the place of its page from 0. */
interface ShapePlace {
	readonly page: number;
	readonly frame: DrawnFrame;
}

/** Puts a shape on a page of the document, or in the header or footer of it that is edited, and returns its name. */
function insertAt(id: ShapeId, { page: number, frame }: ShapePlace): string | undefined {
	const { pages } = drawingLayout();
	const page = pages[number] ?? pages.at(-1);
	if (page === undefined) return undefined;
	const side = editedHeader()?.side ?? "body";
	const { name, ...change } = insertShape(currentDocument(), id, { page, side, frame });
	applyEdit({
		...change,
		name: t("shapes.insert"),
		repeat: () => void insertAt(id, { page: number, frame }),
	});
	return name;
}

function draw(args: Arguments): string | undefined {
	const id = givenShape(args) ?? chosenShape()?.id;
	if (id === undefined) throw new Error(t("problem.choose-shape"));
	const page = givenPage(args);
	const from = pointOf(args, ["x", "y"], page);
	const to = dragEnd(args, from, page);
	const held = { shift: flag(args, "shift"), ctrl: flag(args, "ctrl") };
	const frame = to === undefined ? clickedFrame(id, from) : draggedFrame(id, from, to, held);
	const name = insertAt(id, { page: drawingLayout().pages.indexOf(page), frame });
	leaveDraft();
	spendChosenShape();
	return name;
}

export const commands: Commands = {
	[CHOOSE]: { run: choose, disabled: takesNoShape },
	[DRAW]: { run: draw, disabled: takesNoShape },
};

/** The kinds of object that the Shape menu is for. */
const SHAPES: ReadonlySet<string> = new Set(["shape", "text-box", "connector"]);

function drawingNamed(drawings: readonly Drawing[], name: string): Drawing | undefined {
	const outer = drawings.find((drawing) => holdsObject(drawing, name));
	return outer === undefined || outer.name === name ? outer : drawingNamed(outer.children, name);
}

/** The name of the object whose text a text is or is in a table of. */
function objectAround(where: PressIn | null): string | undefined {
	if (where === null) return undefined;
	if ("object" in where) return where.object;
	return "table" in where ? objectAround(where.in ?? null) : undefined;
}

/** Whether a shape is selected or its text is edited. */
export function isShapeSelected(): boolean {
	const selected = selection();
	const cursor = objectAround(cursorPlace(selected)?.in ?? null);
	const names = selected.kind === "objects" ? selected.names : [cursor ?? []].flat();
	const drawings = currentDocument().drawings.map(({ drawing }) => drawing);
	return names.some((name) => SHAPES.has(drawingNamed(drawings, name)?.kind ?? ""));
}

/** An item for what Press cannot do yet. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true };
}

/** The item of the gallery that chooses a shape. A right-click offers to keep it chosen. */
function shapeAction(session: HeadlessSession, id: ShapeId): MenuAction {
	const shape = galleryName(id);
	return {
		label: shape,
		// Drawn only once the menu is open.
		get drawing() {
			return shapeIcon(id);
		},
		others: [
			{
				label: t("shapes.lock"),
				run: () => void runCommand(session, CHOOSE, { shape, lock: true }),
			},
		],
		run: () => void runCommand(session, CHOOSE, { shape }),
	};
}

/** The items of the Lines category that draw point by point. */
function pathActions(): MenuAction[] {
	return [t("shape.curve"), t("shape.freeform-shape"), t("shape.freeform-scribble")].map(
		unavailable,
	);
}

/** The Shapes submenu of the Insert menu: the shapes used last, then every category. */
export function shapesMenu(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	const category = (label: string, shapes: readonly ShapeId[]): MenuAction => {
		const drawn = shapes.map((id) => shapeAction(session, id));
		return { label, disabled: shapes.length === 0, submenu: [{ label, drawn }] };
	};
	const categories = GALLERY.map(({ name, shapes }) => {
		const { submenu = [], ...item } = category(t(`shapes.${name}`), shapes);
		return { ...item, submenu: name === "lines" ? [...submenu, ...pathActions()] : submenu };
	});
	return {
		...plain(CHOOSE, t("shapes.menu")),
		submenu: [
			category(t("shapes.recent"), recentShapes()),
			...categories,
			unavailable(t("shapes.canvas")),
		],
	};
}

/** The items of the Shape menu around `size`, which opens the Layout dialog. Press can do none of the others yet. */
export function shapeMenu(size: MenuAction): MenuAction[] {
	const others = [
		...[t("shapes.edit"), t("shapes.styles"), t("shapes.fill"), t("shapes.outline")],
		...[t("shapes.effects"), t("shapes.word-art"), t("shapes.text-fill")],
		...[t("shapes.text-outline"), t("shapes.text-effects"), t("shapes.text-direction")],
		...[t("shapes.align-text"), t("shapes.create-link"), t("shapes.break-link")],
		t("shapes.set-default"),
	].map(unavailable);
	return [...others, size, unavailable(t("shapes.format"))];
}
