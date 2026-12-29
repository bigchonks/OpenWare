import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { flag, requiredChoice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { croppedPicture } from "../../model/crop-mode.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import {
	commandDrag,
	type DragPreview,
	framesPreview,
	givenPoint,
	heldKeys,
} from "../../model/drag-preview.ts";
import { canTurn, type Drawing } from "../../model/drawing.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { pointArgument } from "../../model/page-arguments.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import {
	frameOf,
	heldObject,
	type SelectedObject,
	selectedObjects,
} from "../../model/selected-objects.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { shownZoom } from "../../model/shown-zoom.ts";
import { type ObjectSize, sizeObjects } from "../../model/size-objects.ts";
import { turnAngle } from "../../shared/turn-angle.ts";
import type { TurnedFrame } from "../../shared/turned-point.ts";
import { t } from "../../text.ts";
import { angleTo } from "./logic/angle-to.ts";
import { fitsAbove } from "./logic/fits-above.ts";

const DRAG = "object.rotate-drag";
const STEP = "object.rotate-step";
const RIGHT = "arrange.rotate-right";
const LEFT = "arrange.rotate-left";
const FLIP_VERTICAL = "arrange.flip-vertical";
const FLIP_HORIZONTAL = "arrange.flip-horizontal";

const QUARTER_TURN = 90;

/** How far a key turns an object, and what a drag with Shift keeps to a multiple of, in degrees. */
const STEP_DEGREES = 15;

/** The degrees that a key turns an object clockwise, by the direction it goes. */
const STEPS = { right: STEP_DEGREES, left: -STEP_DEGREES } as const;

const DIRECTION_NAMES = ["right", "left"] as const;

// Turning the selected objects

function takesNoTurn(): boolean {
	if (isReadOnly() || selection().kind !== "objects") return true;
	const objects = selectedObjects(drawingLayout());
	return objects.length === 0 || !objects.every(({ drawing }) => canTurn(drawing));
}

/** How an object is turned and mirrored. */
type Turn = Pick<ObjectSize, "rotation" | "flipH" | "flipV">;

/** Turns each selected object as `turn` says, its frame staying where it is, as one step of Undo with a name. */
function turnSelected(name: string, turn: (drawing: Drawing) => Turn): void {
	const layout = drawingLayout();
	const turned = selectedObjects(layout).map(({ drawing, placed }) => ({
		drawing,
		placed,
		size: { ...drawing, ...turn(drawing) },
	}));
	applyEdit({
		name,
		pack: sizeObjects(layout, currentDocument(), turned),
		selection: selection(),
		repeat: () => {
			if (!takesNoTurn()) turnSelected(name, turn);
		},
	});
}

/** Turns each selected object clockwise about its middle. */
function turnBy(name: string, degrees: number): void {
	turnSelected(name, ({ rotation, flipH, flipV }) => {
		return { rotation: turnAngle(rotation + degrees), flipH, flipV };
	});
}

/** Mirrors each selected object left to right. One that is turned then leans the other way. */
function flipHorizontal(): void {
	turnSelected(t("rotate.flip-horizontal"), ({ rotation, flipH, flipV }) => {
		return { rotation: turnAngle(-rotation), flipH: !flipH, flipV };
	});
}

/** Mirrors each selected object top to bottom. */
function flipVertical(): void {
	turnSelected(t("rotate.flip-vertical"), ({ rotation, flipH, flipV }) => {
		return { rotation: turnAngle(-rotation), flipH, flipV: !flipV };
	});
}

function step(args: Arguments): void {
	turnBy(t("rotate.object"), STEPS[requiredChoice(args, "direction", DIRECTION_NAMES)]);
}

/** How far dragging the rotation handle to a point turns the object it is on, in degrees. */
function draggedTurn(args: Arguments, objects: readonly SelectedObject[]): number {
	const held = heldObject(args, objects);
	const page = drawingLayout().pages[held.placed.page];
	if (page === undefined) return 0;
	const angle = angleTo(frameOf(held), pointArgument(args, ["toX", "toY"], page));
	const turned = flag(args, "shift") ? Math.round(angle / STEP_DEGREES) * STEP_DEGREES : angle;
	return turned - frameOf(held).rotation;
}

function dragHandle(args: Arguments): void {
	const degrees = draggedTurn(args, selectedObjects(drawingLayout()));
	if (degrees !== 0) turnBy(t("rotate.object"), degrees);
}

function turning(run: (args: Arguments) => void): Command {
	return { run, disabled: takesNoTurn };
}

export const commands: Commands = {
	[DRAG]: turning(dragHandle),
	[STEP]: turning(step),
	[RIGHT]: turning(() => turnBy(t("rotate.right"), QUARTER_TURN)),
	[LEFT]: turning(() => turnBy(t("rotate.left"), -QUARTER_TURN)),
	[FLIP_VERTICAL]: turning(flipVertical),
	[FLIP_HORIZONTAL]: turning(flipHorizontal),
};

// The Arrange menu

/** The Rotate submenu, whose last item, `more`, opens the Layout dialog. */
export function rotateMenu(
	session: HeadlessSession,
	state: CommandState,
	more: MenuAction,
): MenuAction {
	const { plain } = commandActions(session, state);
	return {
		label: t("rotate.menu"),
		disabled: state.disabled.includes(RIGHT),
		submenu: [
			plain(RIGHT, t("rotate.right")),
			plain(LEFT, t("rotate.left")),
			plain(FLIP_VERTICAL, t("rotate.flip-vertical")),
			plain(FLIP_HORIZONTAL, t("rotate.flip-horizontal")),
			more,
		],
	};
}

// The rotation handle

/** What dragging the rotation handle shows on the page of the object it is on. */
function dragPreview(args: Arguments, page: number): DragPreview {
	const objects = selectedObjects(drawingLayout());
	const degrees = draggedTurn(args, objects);
	const frames = objects
		.filter(({ placed }) => placed.page === page)
		.map(frameOf)
		.map((frame) => ({ ...frame, rotation: frame.rotation + degrees }));
	return framesPreview(page, frames);
}

/** Starts turning the selected objects from the rotation handle that is pressed, or undefined where the press is on none. */
export function pressRotation(
	session: HeadlessSession,
	pressed: MouseEvent,
): PointerDrag | undefined {
	const { target } = pressed;
	if (!(target instanceof Element) || pressed.button !== 0) return undefined;
	const object = target.closest<HTMLElement>("[data-rotates]")?.dataset.rotates;
	if (object === undefined) return undefined;
	// A handle beside the edge of a page may be nearer to the next one, so the page is the object's.
	const { page } = heldObject({ object }, selectedObjects(drawingLayout())).placed;
	return commandDrag({
		session,
		command: DRAG,
		pressed,
		argumentsAt(to, event) {
			if (to.page !== page) return undefined;
			const { x: toX, y: toY } = givenPoint(to);
			return { object, toX, toY, shift: heldKeys(event).shift };
		},
		show: (args) => dragPreview(args, page),
	});
}

/** How far above its object the handle stands, in points at a zoom of 100%: the 28 CSS pixels of its style. */
const HANDLE_DISTANCE = 21;

/** A selected object as its rotation handle is drawn. */
interface TurningObject {
	readonly name: string;
	readonly frame: TurnedFrame;
	/** Whether the handle stands inside the frame, as there is no room above it on the page. */
	readonly isInside: boolean;
}

/** The selected objects of a page, by its place from 0, that have a rotation handle, as a picture in crop mode has not. */
export function turningOnPage(number: number): TurningObject[] {
	if (takesNoTurn()) return [];
	const layout = drawingLayout();
	const page = layout.pages[number];
	if (page === undefined) return [];
	const distance = (HANDLE_DISTANCE * 100) / shownZoom().percent;
	return selectedObjects(layout)
		.filter(({ drawing, placed }) => placed.page === number && drawing.name !== croppedPicture())
		.map((object) => {
			const frame = frameOf(object);
			const isInside = !fitsAbove(frame, page, distance);
			return { name: object.drawing.name, frame, isInside };
		});
}
