import type { HeadlessSession, PressPlace } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { movedAnchor, ownAnchor } from "../../model/anchor-on-page.ts";
import { flag, optionalText, requiredChoice } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, select, selection } from "../../model/document.ts";
import { copyInLine, moveInLine } from "../../model/drop-in-line.ts";
import { headerAround } from "../../model/edited-header.ts";
import { offsetsAt } from "../../model/float-position.ts";
import { cursorArea, type PageArea, type PagePoint, placeAtPoint } from "../../model/hit-test.ts";
import type { Layout, PlacedObject } from "../../model/layout.ts";
import { copyFloating, moveObjects, type ObjectMove } from "../../model/move-objects.ts";
import type { AnchoredDrawing } from "../../model/open-document.ts";
import { nearPage, type Point, pageArgument, pointArgument } from "../../model/page-arguments.ts";
import { objectAround, storyAt } from "../../model/places.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import {
	floats,
	type SelectedObject,
	selectedObjects,
	sizingPageOf,
} from "../../model/selected-objects.ts";
import { cursorAt } from "../../model/selection.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { checkedLength, type SizedObject, sizeObjects } from "../../model/size-objects.ts";
import { t } from "../../text.ts";
import { frameBounds } from "./logic/frame-bounds.ts";
import { handlePull } from "./logic/handle-pull.ts";
import { holdsPoint } from "./logic/holds-point.ts";
import { nearestGuide } from "./logic/nearest-guide.ts";
import { type PulledFrame, pulledFrame } from "./logic/pulled-frame.ts";
import type { TurnedFrame } from "./logic/turned-point.ts";

const DRAG = "object.drag";
const NUDGE = "object.nudge";
const RESIZE = "object.resize";
const RESIZE_KEY = "object.resize-key";

/** How far a key moves or resizes an object, in points: the spacing of the drawing grid, or a little with Ctrl. */
const KEY_STEP = 9;
const FINE_STEP = 1;

/** The shortest that keys make a side, in points. */
const LEAST_SIDE = 1;

/** How far beside an object a drag of it may start, in points, so that a line can be met. */
const NEAR = 3;

/** The ways that arrow keys go, across and down. */
const DIRECTIONS = {
	up: { x: 0, y: -1 },
	down: { x: 0, y: 1 },
	left: { x: -1, y: 0 },
	right: { x: 1, y: 0 },
} as const;

type Direction = keyof typeof DIRECTIONS;

const DIRECTION_NAMES: readonly Direction[] = ["up", "down", "left", "right"];

/** The sizing handles clockwise from the top-left corner, each with the sides of the frame it is on. */
export const HANDLES = [
	{ name: "top-left", side: { x: -1, y: -1 } },
	{ name: "top", side: { x: 0, y: -1 } },
	{ name: "top-right", side: { x: 1, y: -1 } },
	{ name: "right", side: { x: 1, y: 0 } },
	{ name: "bottom-right", side: { x: 1, y: 1 } },
	{ name: "bottom", side: { x: 0, y: 1 } },
	{ name: "bottom-left", side: { x: -1, y: 1 } },
	{ name: "left", side: { x: -1, y: 0 } },
] as const;

type HandleName = (typeof HANDLES)[number]["name"];

const HANDLE_NAMES: readonly HandleName[] = HANDLES.map(({ name }) => name);

// What is selected

/** The selected objects that float, without those in the text of another one, which go with that. */
function floatingObjects(layout: Layout): SelectedObject[] {
	const objects = selectedObjects(layout).filter(floats);
	const names = new Set(objects.map(({ drawing }) => drawing.name));
	return objects.filter(({ placed }) => {
		const around = objectAround(placed.anchored.paragraph.story.where);
		return around === undefined || !names.has(around);
	});
}

function takesNoNudge(): boolean {
	return isReadOnly() || floatingObjects(drawingLayout()).length === 0;
}

function takesNoSize(): boolean {
	return isReadOnly() || selection().kind !== "objects";
}

function frameOf({ drawing, left, top }: Pick<SelectedObject, "drawing" | "left" | "top">) {
	const { width, height, rotation } = drawing;
	return { left, top, width, height, rotation };
}

// Moving floating objects

/** How far objects are moved, in points and in pages. */
interface MoveBy extends Point {
	readonly pages: number;
}

/** Where a move takes an object: the place of its page from 0, and its corner there. */
function movedPlace(layout: Layout, { placed, left, top }: SelectedObject, by: MoveBy) {
	const page = Math.min(layout.pages.length - 1, Math.max(0, placed.page + by.pages));
	return { page, left: left + by.x, top: top + by.y };
}

/** What a move makes of an object's anchor and of its place measured from that. */
function moveOf(layout: Layout, object: SelectedObject, by: MoveBy): ObjectMove {
	const { drawing, placed } = object;
	const place = movedPlace(layout, object, by);
	const { block, line } = movedAnchor(layout, placed, place);
	const page = sizingPageOf(layout, line?.page ?? place.page) ?? object.page;
	return { anchored: placed.anchored, block, offsets: offsetsAt(drawing, place, { page, line }) };
}

function isStill(by: MoveBy): boolean {
	return by.x === 0 && by.y === 0 && by.pages === 0;
}

/** Moves the selected floating objects, or copies of them, as one step of Undo. */
function moveSelected(by: MoveBy, isCopy: boolean): void {
	const layout = drawingLayout();
	const moves = floatingObjects(layout).map((object) => moveOf(layout, object, by));
	if (moves.length === 0 || isStill(by)) return;
	const repeat = () => {
		if (!takesNoNudge()) moveSelected(by, isCopy);
	};
	const document = currentDocument();
	if (isCopy) {
		const { pack, names } = copyFloating(document, moves);
		applyEdit({
			name: t("move-resize.copy"),
			pack,
			selection: { kind: "objects", names },
			repeat,
		});
		return;
	}
	const pack = moveObjects(document, moves);
	applyEdit({ name: t("move-resize.move"), pack, selection: selection(), repeat });
}

function nudge(args: Arguments): void {
	const { x, y } = DIRECTIONS[requiredChoice(args, "direction", DIRECTION_NAMES)];
	const step = flag(args, "fine") ? FINE_STEP : KEY_STEP;
	moveSelected({ x: x * step, y: y * step, pages: 0 }, false);
}

// Dragging

/** A drag of an object from one point to another, with the keys that change what it does. */
interface ObjectDrag {
	readonly from: PagePoint;
	readonly to: PagePoint;
	/** Whether it goes only the way that it goes farther, as with Shift. */
	readonly keepsAxis: boolean;
	readonly isCopy: boolean;
	readonly snaps: boolean;
}

function dragArguments(args: Arguments): ObjectDrag {
	const { pages } = drawingLayout();
	const start = pageArgument(args, "page");
	const end = args.toPage === undefined ? start : pageArgument(args, "toPage");
	return {
		from: { page: pages.indexOf(start), ...pointArgument(args, ["x", "y"], start) },
		to: { page: pages.indexOf(end), ...pointArgument(args, ["toX", "toY"], end) },
		keepsAxis: flag(args, "shift"),
		isCopy: flag(args, "ctrl"),
		snaps: !flag(args, "alt"),
	};
}

/** The object that a drag starts on: a selected one there, or else the one in front, or the first selected one where none is. */
function grabbedObject(layout: Layout, from: PagePoint): PlacedObject | undefined {
	const selected = selection();
	const names = new Set(selected.kind === "objects" ? selected.names : []);
	const here = (layout.pages[from.page]?.objects ?? [])
		.filter((placed) => holdsPoint(frameOf(placed), from, NEAR))
		.reverse();
	const own = here.find(({ drawing }) => names.has(drawing.name));
	return own ?? here[0] ?? layout.objects.find(({ drawing }) => names.has(drawing.name));
}

/** The guides that objects dragged on a page snap to, across and down it: its edges, middle and margins, the other objects, and the tops of paragraphs. */
function guidesOn(layout: Layout, number: number): { across: number[]; down: number[] } {
	const page = layout.pages[number];
	if (page === undefined) return { across: [], down: [] };
	const { width, height, margins, body, objects } = page;
	const dragged = new Set(floatingObjects(layout).map(({ drawing }) => drawing.name));
	const others = objects
		.filter(({ drawing }) => !dragged.has(drawing.name))
		.map((placed) => frameBounds(frameOf(placed)));
	const thirds = (start: number, length: number) => [start, start + length / 2, start + length];
	return {
		across: [
			...thirds(0, width),
			...[margins.left, width - margins.right],
			...others.flatMap((other) => thirds(other.left, other.width)),
		],
		down: [
			...thirds(0, height),
			...[margins.top, height - margins.bottom],
			...others.flatMap((other) => thirds(other.top, other.height)),
			...body.lines.filter(({ box }) => box.line.start === 0).map(({ top }) => top),
		],
	};
}

/** How far a drag moves the selected objects, with the guides that the one it started on snaps to. */
interface PlannedMove {
	readonly by: MoveBy;
	/** The guide across the page and the one down it, or undefined for an axis that snaps to none. */
	readonly across: number | undefined;
	readonly down: number | undefined;
}

/** How far a drag goes along each axis, which is undefined for one that it keeps still. */
function draggedAlong({ from, to, keepsAxis }: ObjectDrag): Partial<Point> {
	const x = to.x - from.x;
	const y = to.y - from.y;
	if (!keepsAxis) return { x, y };
	return Math.abs(x) >= Math.abs(y) ? { x } : { y };
}

/** How far an object goes along one axis, with the guide that it snaps to. */
function snapped(
	moved: number | undefined,
	[start, length]: readonly [start: number, length: number],
	guides: readonly number[],
): { readonly by: number; readonly guide: number | undefined } {
	if (moved === undefined) return { by: 0, guide: undefined };
	const nearest = nearestGuide(start + moved, length, guides);
	return { by: moved + (nearest?.by ?? 0), guide: nearest?.guide };
}

function plannedMove(layout: Layout, grabbed: PlacedObject, drag: ObjectDrag): PlannedMove {
	const moved = draggedAlong(drag);
	const guides = drag.snaps ? guidesOn(layout, drag.to.page) : { across: [], down: [] };
	const { left, top, width, height } = frameBounds(frameOf(grabbed));
	const across = snapped(moved.x, [left, width], guides.across);
	const down = snapped(moved.y, [top, height], guides.down);
	return {
		by: { x: across.by, y: down.by, pages: drag.to.page - drag.from.page },
		across: across.guide,
		down: down.guide,
	};
}

/** The place in the text that an object in line is dropped on, in the text it is in, or undefined where that has none. */
function dropPlace(
	layout: Layout,
	{ anchored }: PlacedObject,
	to: PagePoint,
): PressPlace | undefined {
	const { story } = anchored.paragraph;
	const side = headerAround(layout.document, story.where)?.side ?? "body";
	const place = placeAtPoint(layout, to, side);
	// The picture of an object is known only in the part of the file that holds it.
	const isSamePart = place && storyAt(layout.document, place.in).part === story.part;
	return isSamePart ? place : undefined;
}

/** Whether moving objects to a place leaves them where they are: one that is dropped on itself. */
function staysInPlace(objects: readonly AnchoredDrawing[], place: PressPlace): boolean {
	const [first, ...others] = objects;
	if (first === undefined) return true;
	const { element } = first.paragraph;
	const target = storyAt(currentDocument(), place.in).paragraphs[place.paragraph - 1];
	const isBeside = place.offset === first.offset || place.offset === first.offset + 1;
	return others.length === 0 && target?.element === element && isBeside;
}

/** Puts the selected objects in line, or copies of them, at a place in the text. */
function dropSelected(place: PressPlace, isCopy: boolean): void {
	const objects = selectedObjects(drawingLayout())
		.filter(({ drawing, placed }) => drawing === placed.drawing && !floats({ drawing, placed }))
		.map(({ placed }) => placed.anchored);
	if (objects.length === 0 || (!isCopy && staysInPlace(objects, place))) return;
	const drop = isCopy ? copyInLine : moveInLine;
	const { pack, names } = drop(currentDocument(), objects, place);
	applyEdit({
		name: isCopy ? t("move-resize.copy") : t("move-resize.move"),
		pack,
		selection: { kind: "objects", names },
		repeat: () => {
			if (!isReadOnly()) dropSelected(place, isCopy);
		},
	});
}

function dragObject(args: Arguments): void {
	const drag = dragArguments(args);
	const layout = drawingLayout();
	const grabbed = grabbedObject(layout, drag.from);
	if (grabbed === undefined) throw new Error(t("problem.no-object-selected"));
	const { name, wrapping } = grabbed.drawing;
	const selected = selection();
	const isSelected = selected.kind === "objects" && selected.names.includes(name);
	if (!isSelected) select({ kind: "objects", names: [name] });
	if (wrapping !== "in-line") {
		moveSelected(plannedMove(layout, grabbed, drag).by, drag.isCopy);
		return;
	}
	const place = dropPlace(layout, grabbed, drag.to);
	if (place !== undefined) dropSelected(place, drag.isCopy);
}

// Resizing

/** A selected object with the frame that it gets. */
interface Reframed {
	readonly object: SelectedObject;
	readonly frame: PulledFrame;
}

/** Where the frame that an object gets is saved: from its anchor for one that floats, and in its group for one inside that. */
function newCorner(
	layout: Layout,
	{ object, frame }: Reframed,
): Pick<SizedObject, "offsets" | "shift"> {
	const { drawing, placed, page, left, top } = object;
	if (drawing !== placed.drawing) {
		return { shift: { across: frame.left - left, down: frame.top - top } };
	}
	if (!floats(object)) return {};
	const { line } = ownAnchor(layout, placed);
	return { offsets: offsetsAt(drawing, frame, { page, line }) };
}

function sizedObject(layout: Layout, reframed: Reframed): SizedObject {
	const { object, frame } = reframed;
	const { drawing, placed } = object;
	const width = checkedLength(frame.width);
	const height = checkedLength(frame.height);
	return {
		drawing,
		story: placed.anchored.paragraph.story,
		size: {
			width,
			height,
			// A side that keeps its length goes on following the page.
			relativeWidth: width === drawing.width ? drawing.relativeWidth : undefined,
			relativeHeight: height === drawing.height ? drawing.relativeHeight : undefined,
			rotation: drawing.rotation,
			keepsRatio: drawing.keepsRatio,
			flipH: drawing.flipH !== frame.flipsH,
			flipV: drawing.flipV !== frame.flipsV,
		},
		...newCorner(layout, reframed),
	};
}

/** Gives the selected objects other frames, as one step of Undo. */
function reframe(objects: readonly Reframed[], repeat: () => void): void {
	if (objects.length === 0) return;
	const layout = drawingLayout();
	const sized = objects.map((each) => sizedObject(layout, each));
	applyEdit({
		name: t("move-resize.resize"),
		pack: sizeObjects(currentDocument(), sized),
		selection: selection(),
		repeat: () => {
			if (!takesNoSize()) repeat();
		},
	});
}

/** The selected object whose handle is dragged: the one that `object` names, or else the first. */
function pulledObject(args: Arguments, objects: readonly SelectedObject[]) {
	const name = optionalText(args, "object");
	const pulled = objects.find(({ drawing }) => name === undefined || drawing.name === name);
	if (pulled === undefined) throw new Error(t("problem.no-object-selected"));
	return pulled;
}

/** The frames that dragging a handle gives the selected objects, all in the proportion of the one it is on. */
function pulledFrames(args: Arguments): Reframed[] {
	const layout = drawingLayout();
	const handle = requiredChoice(args, "handle", HANDLE_NAMES);
	const side = HANDLES.find(({ name }) => name === handle)?.side ?? { x: 0, y: 0 };
	const objects = selectedObjects(layout);
	const pulled = pulledObject(args, objects);
	const page = layout.pages[pulled.placed.page];
	if (page === undefined) return [];
	const to = pointArgument(args, ["toX", "toY"], page);
	const keepsRatio = flag(args, "shift") || pulled.drawing.keepsRatio;
	const fromCentre = flag(args, "ctrl");
	const pull = handlePull(frameOf(pulled), { side, to, keepsRatio, fromCentre });
	return objects.map((object) => ({
		object,
		frame: pulledFrame(frameOf(object), { ...pull, side, fromCentre }),
	}));
}

function resize(args: Arguments): void {
	reframe(pulledFrames(args), () => resize({ ...args, object: undefined }));
}

/** The length of a side that a key makes longer or shorter, or as it is. */
function steppedSide(own: number, step: number): number {
	return Math.max(Math.min(own, LEAST_SIDE), own + step);
}

function resizeByKey(args: Arguments): void {
	const { x, y } = DIRECTIONS[requiredChoice(args, "direction", DIRECTION_NAMES)];
	const step = flag(args, "fine") ? FINE_STEP : KEY_STEP;
	const objects = selectedObjects(drawingLayout()).map((object) => {
		const frame = frameOf(object);
		return {
			object,
			frame: {
				...frame,
				width: steppedSide(frame.width, x * step),
				height: steppedSide(frame.height, -y * step),
				flipsH: false,
				flipsV: false,
			},
		};
	});
	reframe(objects, () => resizeByKey(args));
}

export const commands: Commands = {
	[DRAG]: { run: dragObject, disabled: isReadOnly },
	[NUDGE]: { run: nudge, disabled: takesNoNudge },
	[RESIZE]: { run: resize, disabled: takesNoSize },
	[RESIZE_KEY]: { run: resizeByKey, disabled: takesNoSize },
};

// The pointer

/** What a drag under way shows: where letting go would put the objects, and what they snap to. */
interface DragPreview {
	/** The place of the page it is over, from 0. */
	readonly page: number;
	readonly frames: readonly TurnedFrame[];
	readonly across: number | undefined;
	readonly down: number | undefined;
	/** Where in the text an object in line would go. */
	readonly caret: PageArea | undefined;
}

const [preview, setPreview] = createSignal<DragPreview | null>(null);

export { preview };

/** How far the pointer moves, in CSS pixels, before a press on an object is a drag. */
const DRAG_DISTANCE = 4;

function heldKeys(event: MouseEvent) {
	return { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey };
}

/** The coordinates of a point as a command takes them. */
function givenPoint({ page, x, y }: PagePoint): Point {
	const { width = 0, height = 0 } = drawingLayout().pages[page] ?? {};
	return { x: nearPage(x, width), y: nearPage(y, height) };
}

/** What moving the selected objects shows. */
function movePreview(args: Arguments): DragPreview | null {
	const planned = dragArguments(args);
	const layout = drawingLayout();
	const grabbed = grabbedObject(layout, planned.from);
	if (grabbed === undefined) return null;
	const nothing = { page: planned.to.page, frames: [], across: undefined, down: undefined };
	if (grabbed.drawing.wrapping === "in-line") {
		const place = dropPlace(layout, grabbed, planned.to);
		return { ...nothing, caret: place && cursorArea(layout, cursorAt(place)) };
	}
	const { by, across, down } = plannedMove(layout, grabbed, planned);
	const frames = floatingObjects(layout)
		.map((object) => ({ frame: frameOf(object), place: movedPlace(layout, object, by) }))
		.filter(({ place }) => place.page === planned.to.page)
		.map(({ frame, place }) => ({ ...frame, left: place.left, top: place.top }));
	return { ...nothing, frames, across, down, caret: undefined };
}

/** What resizing the selected objects shows, on the page of the one whose handle is dragged. */
function resizePreview(args: Arguments, page: number): DragPreview {
	const frames = pulledFrames(args)
		.filter(({ object }) => object.placed.page === page)
		.map(({ frame }) => frame);
	return { page, frames, across: undefined, down: undefined, caret: undefined };
}

/** What a drag that runs a command needs. */
interface CommandDrag {
	readonly session: HeadlessSession;
	readonly command: string;
	/** The press that it starts with. */
	readonly pressed: MouseEvent;
	/** The command's arguments once the pointer is at a point, or undefined where that is no place for it. */
	argumentsAt(point: PagePoint, event: MouseEvent): Arguments | undefined;
	show(args: Arguments): DragPreview | null;
}

/** A drag that shows what a command would do until the button is let go, and then runs it. */
function commandDrag(drag: CommandDrag): PointerDrag {
	const { session, command, pressed } = drag;
	let args: Arguments | undefined;
	return {
		move(point, event) {
			const away = Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY);
			if (args === undefined && away < DRAG_DISTANCE) return;
			args = drag.argumentsAt(point, event) ?? args;
			if (args !== undefined) setPreview(drag.show(args));
		},
		drop() {
			setPreview(null);
			if (args === undefined) return false;
			void runCommand(session, command, args);
			return true;
		},
		cancel: () => setPreview(null),
	};
}

/** Starts moving the selected objects from a point of one of them, or tells that they cannot be moved. */
export function grabObject(
	session: HeadlessSession,
	pressed: MouseEvent,
	from: PagePoint,
): PointerDrag | undefined {
	if (isReadOnly() || pressed.button !== 0) return undefined;
	const start = { page: from.page + 1, ...givenPoint(from) };
	return commandDrag({
		session,
		command: DRAG,
		pressed,
		argumentsAt(to, event) {
			const { x: toX, y: toY } = givenPoint(to);
			const keys = { ...heldKeys(event), alt: event.altKey };
			return { ...start, toPage: to.page + 1, toX, toY, ...keys };
		},
		show: movePreview,
	});
}

/** Starts resizing the selected objects from the handle that is pressed, or moving them from the edge of a frame. Undefined where the press is on neither. */
export function pressHandle(
	session: HeadlessSession,
	pressed: MouseEvent,
	from: PagePoint,
): PointerDrag | undefined {
	const { target } = pressed;
	if (!(target instanceof Element) || pressed.button !== 0) return undefined;
	if (target.closest("[data-object-edge]") !== null) return grabObject(session, pressed, from);
	const held = target.closest<HTMLElement>("[data-handle]")?.dataset;
	if (held === undefined) return undefined;
	const { handle, of: object } = held;
	return commandDrag({
		session,
		command: RESIZE,
		pressed,
		argumentsAt(to, event) {
			if (to.page !== from.page) return undefined;
			const { x: toX, y: toY } = givenPoint(to);
			return { handle, object, toX, toY, ...heldKeys(event) };
		},
		show: (args) => resizePreview(args, from.page),
	});
}

// What is drawn on the pages

/** A selected object as its handles are drawn. */
interface HandledObject {
	readonly name: string;
	readonly frame: TurnedFrame;
	/** Whether it can be moved by the edge of its frame, as one inside a group cannot. */
	readonly isWhole: boolean;
}

/** The selected objects of a page, by its place from 0, that have handles, and the marks of their anchors. */
export function handledOnPage(page: number): {
	objects: HandledObject[];
	anchors: { left: number; top: number }[];
} {
	if (takesNoSize()) return { objects: [], anchors: [] };
	const layout = drawingLayout();
	const selected = selectedObjects(layout);
	const objects = selected
		.filter(({ placed }) => placed.page === page)
		.map((object) => ({
			name: object.drawing.name,
			frame: frameOf(object),
			isWhole: object.drawing === object.placed.drawing,
		}));
	const anchors = selected.filter(floats).flatMap(({ placed }) => {
		const { line } = ownAnchor(layout, placed);
		return line?.page === page ? [{ left: line.left, top: line.top }] : [];
	});
	return { objects, anchors };
}
