import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { requiredChoice } from "../../model/arguments.ts";
import { changePictures } from "../../model/change-pictures.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { setCroppedPicture } from "../../model/crop-mode.ts";
import { currentDocument, isReadOnly } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import { framedPicture } from "../../model/framed-picture.ts";
import type { PagePoint } from "../../model/hit-test.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { onlyPicture } from "../../model/only-picture.ts";
import { withPicture } from "../../model/package.ts";
import type { Point } from "../../model/page-arguments.ts";
import { pngFile } from "../../model/png-file.ts";
import { isOnObject, pointInFrame, pointInPicture } from "../../model/point-in-picture.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import { readPixels } from "../../model/read-pixels.ts";
import { imageFile, removingBackground, setRemoving } from "../../model/removing-background.ts";
import type { SelectedObject } from "../../model/selected-objects.ts";
import { withoutBackground, withWholeBackground } from "../../model/without-background.ts";
import { t } from "../../text.ts";
import { clearPixels } from "./logic/clear-pixels.ts";
import { cutOut } from "./logic/cut-out.ts";
import { edgeBackground } from "./logic/edge-background.ts";
import { keptPart } from "./logic/kept-part.ts";
import { tintedBackground } from "./logic/tinted-background.ts";
import { withMark } from "./logic/with-mark.ts";

const START = "picture.remove-background";
const MARK = "picture.mark-area";
const KEEP = "picture.keep-changes";
const DISCARD = "picture.discard-changes";

const MARKS = ["keep", "remove"] as const;

type MarkKind = (typeof MARKS)[number];

type Removing = NonNullable<ReturnType<typeof removingBackground>>;

/** The most pixels along a side of a picture whose background is removed, and of the tint that shows what of it is. */
const MOST_PIXELS = 4096;
const MOST_TINTED = 1600;

/** What dragging on the picture marks, or null while it does what it always does. */
const [markKind, setMarkKind] = createSignal<MarkKind | null>(null);

/** The mark being drawn, in points from the corner of the picture's frame, or null while none is. */
const [drawnMark, setDrawnMark] = createSignal<{
	readonly mark: MarkKind;
	readonly from: Point;
	readonly to: Point;
} | null>(null);

export { drawnMark, markKind };

// Starting

/** What an earlier removal left of a picture: which pixels it cleared, or null where there was none that fits the picture. */
async function clearedBefore(
	{ removal }: Drawing,
	shown: Uint8Array,
	{ width, height }: { readonly width: number; readonly height: number },
): Promise<Uint8Array | null> {
	if (removal === null) return null;
	const pixels = await readPixels(shown, { most: MOST_PIXELS });
	return pixels?.width === width && pixels.height === height ? clearPixels(pixels) : null;
}

/** Reads a picture to remove its background. Throws where Press cannot read its pixels. */
async function readRemoving(drawing: Drawing): Promise<Removing> {
	const original = drawing.removal?.original ?? drawing.image ?? "";
	const [shown, whole] = [imageFile(drawing.image), imageFile(original)];
	const pixels = whole && (await readPixels(whole, { most: MOST_PIXELS }));
	if (shown === undefined || pixels === undefined) throw new Error(t("problem.no-pixels"));
	const before = await clearedBefore(drawing, shown, pixels);
	const marks = before === null ? [] : (drawing.removal?.marks ?? []);
	const background = before ?? edgeBackground(pixels);
	return { name: drawing.name, shown, original, pixels, background, before, marks };
}

async function start(): Promise<void> {
	const drawing = onlyPicture()?.drawing;
	if (drawing === undefined || removingBackground() !== undefined) return;
	const removing = await readRemoving(drawing);
	// Another picture may be selected, or this one changed, by the time that its file is read.
	if (isReadOnly() || onlyPicture()?.drawing.element !== drawing.element) return;
	setCroppedPicture(null);
	setMarkKind(null);
	setRemoving(removing);
}

// Marking

function markArea(args: Arguments): void {
	const [removing, picture] = [removingBackground(), onlyPicture()];
	if (removing === undefined || picture === undefined) return;
	const mark = {
		mark: requiredChoice(args, "mark", MARKS),
		from: pointInPicture(args, picture),
		to: pointInPicture({ x: args.toX ?? args.x, y: args.toY ?? args.y }, picture),
	};
	setRemoving({
		...removing,
		background: withMark(removing.pixels, removing.background, mark),
		marks: [...removing.marks, mark],
	});
}

// Ending

/** Shows the picture without its background, as one step of Undo. */
function showCutOut(picture: SelectedObject, removing: Removing, bytes: Uint8Array): void {
	const { part } = picture.placed.anchored.paragraph.story;
	const { pixels, background, marks } = removing;
	const image = { bytes, extension: "png", type: "image/png" } as const;
	const { pack, id } = withPicture(currentDocument().pack, part, image);
	const kept = keptPart(background, pixels);
	changePictures(
		t("pictures.remove-background"),
		{
			pack,
			change: (own, { drawing }) => withoutBackground(own, drawing, { id, marks, kept }),
		},
		// The marks are for this picture alone.
		() => undefined,
	);
}

/** Shows the picture's whole background again where an earlier removal was kept, as one step of Undo. */
function showBackground(): void {
	if (isReadOnly() || (onlyPicture()?.drawing.removal ?? null) === null) return;
	const { pack } = currentDocument();
	changePictures(
		t("remove-background.discard"),
		{ pack, change: (own, { drawing }) => withWholeBackground(own, drawing) },
		showBackground,
	);
}

function discard(): void {
	setRemoving(null);
	showBackground();
}

async function keep(): Promise<void> {
	const removing = removingBackground();
	if (removing === undefined) return;
	const { pixels, background, before } = removing;
	if (background === before) {
		setRemoving(null);
		return;
	}
	if (!background.includes(1)) {
		discard();
		return;
	}
	const bytes = await pngFile({ ...pixels, data: cutOut(pixels, background) });
	const picture = onlyPicture();
	if (picture === undefined || removingBackground() !== removing) return;
	setRemoving(null);
	showCutOut(picture, removing, bytes);
}

/** A command for while background removal is on. */
function whileRemoving(run: Command["run"]): Command {
	return { run, disabled: () => removingBackground() === undefined };
}

export const commands: Commands = {
	[START]: { run: start, disabled: () => isReadOnly() || onlyPicture() === undefined },
	[MARK]: whileRemoving(markArea),
	[KEEP]: whileRemoving(keep),
	[DISCARD]: whileRemoving(discard),
};

/** Starts a session with no background being removed. */
export function startRemoveBackground(): void {
	setRemoving(null);
	setMarkKind(null);
	setDrawnMark(null);
}

// The menu

/** The submenu of the Picture menu that removes a background. */
export function removeBackgroundAction(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	const label = t("pictures.remove-background");
	const marking = (mark: MarkKind, name: string): MenuAction => ({
		...plain(MARK, name),
		isChoice: true,
		checked: removingBackground() !== undefined && markKind() === mark,
		run: () => setMarkKind(mark),
	});
	return {
		label,
		disabled: state.disabled.includes(START),
		submenu: [
			plain(START, label),
			marking("keep", t("remove-background.mark-keep")),
			marking("remove", t("remove-background.mark-remove")),
			plain(DISCARD, t("remove-background.discard")),
			plain(KEEP, t("remove-background.keep")),
		],
	};
}

// The page

/** What shows on a page, by its place from 0, of the background being removed. */
export function removingOnPage(page: number) {
	const [removing, object] = [removingBackground(), onlyPicture()];
	if (removing === undefined || object?.placed.page !== page) return undefined;
	const { drawing, flipH, flipV } = object;
	const { background, pixels, original } = removing;
	return {
		...framedPicture(object),
		...{ drawing, flipH, flipV, original },
		tint: tintedBackground(background, pixels, MOST_TINTED),
	};
}

/** Whether a press is on a handle of the selected picture, which sizes or turns it. */
function isOnHandle({ target }: MouseEvent): boolean {
	return target instanceof Element && target.closest("[data-handle], [data-rotates]") !== null;
}

function within(value: number, most: number): number {
	return Math.min(most, Math.max(0, value));
}

/** Draws a mark from a point of the picture's frame as far as the pointer is dragged. */
function markDrag(
	session: HeadlessSession,
	object: SelectedObject,
	{ mark, from }: { readonly mark: MarkKind; readonly from: Point },
): PointerDrag {
	const { width, height } = object.drawing;
	let to = from;
	setDrawnMark({ mark, from, to });
	return {
		move(point) {
			if (point.page !== object.placed.page) return;
			const { x, y } = pointInFrame(object, point);
			to = { x: within(x, width), y: within(y, height) };
			setDrawnMark({ mark, from, to });
		},
		drop() {
			setDrawnMark(null);
			void runCommand(session, MARK, { mark, ...from, toX: to.x, toY: to.y });
			return true;
		},
		cancel: () => setDrawnMark(null),
	};
}

/** Starts a mark where the picture is pressed on while its background is being removed, or keeps the changes where the press is outside it. Undefined for a press that does neither. */
export function pressPicture(
	session: HeadlessSession,
	pressed: MouseEvent,
	point: PagePoint,
): PointerDrag | undefined {
	const object = onlyPicture();
	const isRemoving = removingBackground() !== undefined && object !== undefined;
	if (!isRemoving || pressed.button !== 0 || isOnHandle(pressed)) return undefined;
	const from = pointInFrame(object, point);
	if (!isOnObject(object, point, from)) {
		void runCommand(session, KEEP);
		return { move() {} };
	}
	const mark = markKind();
	return mark === null ? undefined : markDrag(session, object, { mark, from });
}
