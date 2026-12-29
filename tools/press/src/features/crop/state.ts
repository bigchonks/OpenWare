import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { numberWithin, optionalFlag, requiredChoice, requiredText } from "../../model/arguments.ts";
import { changeParagraphs } from "../../model/change-paragraphs.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { croppedPicture, setCroppedPicture } from "../../model/crop-mode.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { commandDrag, framesPreview, givenPoint, heldKeys } from "../../model/drag-preview.ts";
import { type FramedPicture, framedPicture } from "../../model/framed-picture.ts";
import type { PagePoint } from "../../model/hit-test.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { onlyPicture } from "../../model/only-picture.ts";
import type { Point } from "../../model/page-arguments.ts";
import { cropTo, mirroredBox } from "../../model/picture-crop.ts";
import { openPicturePane } from "../../model/picture-pane.ts";
import { shapedPicture } from "../../model/plain-picture.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import { reframedObject } from "../../model/reframed-object.ts";
import { floats, type SelectedObject } from "../../model/selected-objects.ts";
import { selectedPictures } from "../../model/selected-pictures.ts";
import {
	GALLERY,
	galleryName,
	galleryShape,
	type ShapeId,
	shapeNamed,
} from "../../model/shape-gallery.ts";
import { shapeIcon } from "../../model/shape-icon.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import { MOST_POINTS, sizeObjects, sizeProblem } from "../../model/size-objects.ts";
import { HANDLES } from "../../model/sizing-handles.ts";
import { type TurnedFrame, turnedPoint } from "../../shared/turned-point.ts";
import { t } from "../../text.ts";
import { croppedFrame, type Edges } from "./logic/cropped-frame.ts";
import { leastShown } from "./logic/least-shown.ts";
import { pulledEdges } from "./logic/pulled-edges.ts";
import { ratioEdges } from "./logic/ratio-edges.ts";
import { scaledPicture } from "./logic/scaled-picture.ts";

const MODE = "picture.crop-mode";
const CROP = "picture.crop";
const TO_SHAPE = "picture.crop-to-shape";
const ASPECT_RATIO = "picture.aspect-ratio";
const FILL = "picture.crop-fill";
const FIT = "picture.crop-fit";
const POSITION = "picture.crop-position";

/** The least of a picture that a crop leaves, across and down, in points. */
const LEAST = 1;

/** How far rounding may take what is left below that. */
const ROUNDING = 1e-6;

/** The aspect ratios that the menu offers, by the way they lie. */
const RATIOS = {
	square: ["1:1"],
	portrait: ["2:3", "3:4", "3:5", "4:5"],
	landscape: ["3:2", "4:3", "5:3", "5:4", "16:9", "16:10"],
} as const;

type Ratio = (typeof RATIOS)[keyof typeof RATIOS][number];

const RATIO_NAMES: readonly Ratio[] = Object.values(RATIOS).flat();

// What is cropped

function takesNoCrop(): boolean {
	return isReadOnly() || onlyPicture() === undefined;
}

function takesNoShape(): boolean {
	return isReadOnly() || selectedPictures(drawingLayout()).length === 0;
}

// Changing the crop

/** How much of a picture shows in its frame along each axis. */
function shownSides({ frame, picture }: FramedPicture): { across: number; down: number } {
	const { left, top, width, height } = picture;
	return {
		across: Math.min(frame.width, left + width) - Math.max(0, left),
		down: Math.min(frame.height, top + height) - Math.max(0, top),
	};
}

/** Throws where a crop leaves too little of the picture, less than what showed of a tiny one. */
function checkShown(before: FramedPicture, after: FramedPicture): void {
	const [was, is] = [shownSides(before), shownSides(after)];
	const isEnough = (axis: "across" | "down") => is[axis] >= Math.min(LEAST, was[axis]) - ROUNDING;
	if (!isEnough("across") || !isEnough("down")) throw new Error(t("problem.crop-leaves-nothing"));
}

function isSame(one: FramedPicture, other: FramedPicture): boolean {
	const sides = ["left", "top", "width", "height"] as const;
	return sides.every(
		(side) => one.frame[side] === other.frame[side] && one.picture[side] === other.picture[side],
	);
}

/** What a command makes of a picture in its frame. */
type CropChange = (cropped: FramedPicture) => FramedPicture;

/** Changes the crop of the selected picture, as one step of Undo with a name. */
function changeCrop(name: string, change: CropChange): void {
	const object = onlyPicture();
	if (object === undefined) return;
	const before = framedPicture(object);
	const after = change(before);
	if (isSame(before, after)) return;
	checkShown(before, after);
	const layout = drawingLayout();
	const { frame } = after;
	const { flipH, flipV } = object;
	const shown = mirroredBox(after.picture, { ...frame, flipH, flipV });
	const { drawing, placed, size, ...moved } = reframedObject(layout, object, frame);
	// A frame that stays keeps what it is lined up with.
	const place = frame === before.frame ? {} : moved;
	applyEdit({
		name,
		pack: sizeObjects(layout, currentDocument(), [
			{ drawing, placed, size, ...place, crop: cropTo(shown, frame) },
		]),
		selection: selection(),
		repeat: () => {
			if (!takesNoCrop()) changeCrop(name, change);
		},
	});
}

/** A picture once the edges of its frame have moved, itself staying where it is. */
function withEdges({ frame, picture }: FramedPicture, edges: Edges): FramedPicture {
	return {
		frame: croppedFrame(frame, edges),
		picture: { ...picture, left: picture.left - edges.left, top: picture.top - edges.top },
	};
}

/** A length that an argument holds, or undefined when it is left out. */
function givenLength(args: Arguments, name: string): number | undefined {
	const [least, most] = [-MOST_POINTS, MOST_POINTS];
	const message = t("problem.points-between", { name, least, most });
	return numberWithin(args[name], [least, most], message);
}

function givenEdges(args: Arguments): Edges {
	return {
		left: givenLength(args, "left") ?? 0,
		top: givenLength(args, "top") ?? 0,
		right: givenLength(args, "right") ?? 0,
		bottom: givenLength(args, "bottom") ?? 0,
	};
}

function crop(args: Arguments): void {
	const edges = givenEdges(args);
	changeCrop(t("pictures.crop"), (cropped) => withEdges(cropped, edges));
}

function cropToRatio(args: Arguments): void {
	const [width = 1, height = 1] = requiredChoice(args, "ratio", RATIO_NAMES).split(":").map(Number);
	changeCrop(t("crop.aspect-ratio"), (cropped) =>
		withEdges(cropped, ratioEdges(cropped.frame, width / height)),
	);
	setCroppedPicture(onlyPicture()?.drawing.name ?? null);
}

function scaleInside(name: string, until: "covers" | "fits"): void {
	changeCrop(name, ({ frame, picture }) => {
		return { frame, picture: scaledPicture(picture, frame, until) };
	});
}

function setMode(args: Arguments): void {
	const isOn = optionalFlag(args, "on") ?? croppedPicture() === null;
	setCroppedPicture(isOn ? (onlyPicture()?.drawing.name ?? null) : null);
}

// The Crop section of the Format Picture pane

/** The lengths of the section under each of its headings, by the names the command takes. */
export const SECTION_FIELDS = {
	"picture-position": ["pictureWidth", "pictureHeight", "offsetX", "offsetY"],
	"crop-position": ["cropWidth", "cropHeight", "cropLeft", "cropTop"],
} as const;

type SectionField = (typeof SECTION_FIELDS)[keyof typeof SECTION_FIELDS][number];

/** The lengths of the section that a side has, which are never below 0. */
const SIDES: ReadonlySet<SectionField> = new Set([
	"pictureWidth",
	"pictureHeight",
	"cropWidth",
	"cropHeight",
]);

/** The lengths that only a picture with text wrapping has. */
const FLOATING: ReadonlySet<SectionField> = new Set(["cropLeft", "cropTop"]);

/** The shortest and the longest that a length of the section can be, in points. */
export function fieldRange(field: SectionField): readonly [least: number, most: number] {
	return [SIDES.has(field) ? 0 : -MOST_POINTS, MOST_POINTS];
}

/** What the section shows of a picture. */
function lengthsOf({ frame, picture }: FramedPicture): Record<SectionField, number> {
	return {
		pictureWidth: picture.width,
		pictureHeight: picture.height,
		offsetX: picture.left + (picture.width - frame.width) / 2,
		offsetY: picture.top + (picture.height - frame.height) / 2,
		cropWidth: frame.width,
		cropHeight: frame.height,
		cropLeft: frame.left,
		cropTop: frame.top,
	};
}

/** What the section shows and which of its lengths are disabled, or undefined unless one picture is selected. */
export function sectionSettings() {
	const object = onlyPicture();
	if (object === undefined) return undefined;
	const lengths = lengthsOf(framedPicture(object));
	const isDisabled = (field: SectionField) => FLOATING.has(field) && !floats(object);
	return { lengths, isDisabled };
}

type GivenLengths = Partial<Record<SectionField, number>>;

/** The lengths that the arguments of the section hold. */
function givenLengths(args: Arguments): GivenLengths {
	const fields = Object.values(SECTION_FIELDS).flat();
	return Object.fromEntries(
		fields.flatMap((field) => {
			const length = SIDES.has(field)
				? numberWithin(args[field], fieldRange(field), sizeProblem())
				: givenLength(args, field);
			return length === undefined ? [] : [[field, length]];
		}),
	);
}

/** A picture whose crop frame has another size, its left and top edges staying, and another corner on the page. */
function withFrame(cropped: FramedPicture, given: GivenLengths): FramedPicture {
	const { width, height } = cropped.frame;
	const { frame, picture } = withEdges(cropped, {
		left: 0,
		top: 0,
		right: width - (given.cropWidth ?? width),
		bottom: height - (given.cropHeight ?? height),
	});
	const corner = { left: given.cropLeft ?? frame.left, top: given.cropTop ?? frame.top };
	return { frame: { ...frame, ...corner }, picture };
}

/** A picture with another size and offset inside its frame. */
function withPicture(cropped: FramedPicture, given: GivenLengths): FramedPicture {
	const { frame } = cropped;
	const { pictureWidth, pictureHeight, offsetX, offsetY } = { ...lengthsOf(cropped), ...given };
	const picture = {
		left: offsetX + (frame.width - pictureWidth) / 2,
		top: offsetY + (frame.height - pictureHeight) / 2,
		width: pictureWidth,
		height: pictureHeight,
	};
	return { frame, picture };
}

/** Whether some of the fields named are given. */
function givesSome(given: GivenLengths, fields: readonly SectionField[]): boolean {
	return fields.some((field) => given[field] !== undefined);
}

function setPosition(args: Arguments): void {
	const given = givenLengths(args);
	const object = onlyPicture();
	const isInText = object !== undefined && !floats(object);
	if (isInText && givesSome(given, [...FLOATING])) throw new Error(t("problem.crop-in-line"));
	changeCrop(t("pictures.crop"), (cropped) => {
		const framed = givesSome(given, SECTION_FIELDS["crop-position"])
			? withFrame(cropped, given)
			: cropped;
		return givesSome(given, SECTION_FIELDS["picture-position"])
			? withPicture(framed, given)
			: framed;
	});
}

// Cropping to a shape

/** The categories of preset shapes that a picture can have the outline of: those of the gallery that are no lines. */
const CATEGORIES = GALLERY.filter(({ name }) => name !== "lines").map(({ name, shapes }) => ({
	name,
	shapes: shapes.filter((id) => galleryShape(id).isTextBox !== true),
}));

/** Gives the selected pictures the outline of a shape, as one step of Undo. */
function cropTogether(id: ShapeId): void {
	const { preset } = galleryShape(id);
	const changes = selectedPictures(drawingLayout()).map(({ drawing, placed }) => {
		const { story } = placed.anchored.paragraph;
		return [
			{ element: drawing.element, story },
			(own: typeof drawing.element) => shapedPicture(own, preset),
		] as const;
	});
	applyEdit({
		name: t("crop.to-shape"),
		pack: changeParagraphs(currentDocument(), new Map(changes)),
		selection: selection(),
		repeat: () => {
			if (!takesNoShape()) cropTogether(id);
		},
	});
}

function cropToShape(args: Arguments): void {
	const name = requiredText(args, "shape");
	const id = shapeNamed(name);
	if (id === undefined || !CATEGORIES.some(({ shapes }) => shapes.includes(id))) {
		throw new Error(t("problem.no-shape", { name }));
	}
	cropTogether(id);
}

function cropping(run: (args: Arguments) => void): Command {
	return { run, disabled: takesNoCrop };
}

export const commands: Commands = {
	[MODE]: cropping(setMode),
	[CROP]: cropping(crop),
	[TO_SHAPE]: { run: cropToShape, disabled: takesNoShape },
	[ASPECT_RATIO]: cropping(cropToRatio),
	[FILL]: cropping(() => scaleInside(t("crop.fill"), "covers")),
	[FIT]: cropping(() => scaleInside(t("crop.fit"), "fits")),
	[POSITION]: cropping(setPosition),
};

// The pane

/** Whether the Format Picture pane is open. */
export function isPicturePaneOpen(): boolean {
	return sidePane() === "format-picture";
}

export function closePicturePane(): void {
	if (isPicturePaneOpen()) setSidePane(null);
}

/** Starts a session with no picture in crop mode and without the pane. */
export function startCrop(): void {
	setCroppedPicture(null);
	closePicturePane();
}

/** Runs the section's command with a length that was typed into it. */
export function setLength(session: HeadlessSession, field: SectionField, length: number): void {
	void runCommand(session, POSITION, { [field]: length });
}

// The menu

/** The Crop submenu of the Picture menu, and the item that opens and closes the Format Picture pane. */
export function cropActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const shapeItem = (id: ShapeId): MenuAction => {
		const shape = galleryName(id);
		return {
			label: shape,
			// Drawn only once the menu is open.
			get drawing() {
				return shapeIcon(id);
			},
			run: () => void runCommand(session, TO_SHAPE, { shape }),
		};
	};
	const shapes = CATEGORIES.map(({ name, shapes: ids }): MenuAction => {
		const label = t(`shapes.${name}`);
		return { label, submenu: [{ label, drawn: ids.map(shapeItem) }] };
	});
	const ratios = (["square", "portrait", "landscape"] as const).map((name): MenuAction => {
		const items = RATIOS[name].map((ratio) => ({
			label: ratio,
			run: () => void runCommand(session, ASPECT_RATIO, { ratio }),
		}));
		return { label: t(`crop.${name}`), group: items };
	});
	const crop: MenuAction = {
		...plain(MODE, t("pictures.crop")),
		submenu: [
			{ ...plain(MODE, t("pictures.crop")), checked: croppedPicture() !== null },
			{ ...plain(TO_SHAPE, t("crop.to-shape")), submenu: shapes },
			{ ...plain(ASPECT_RATIO, t("crop.aspect-ratio")), submenu: ratios },
			plain(FILL, t("crop.fill")),
			plain(FIT, t("crop.fit")),
		],
	};
	const format: MenuAction = {
		label: t("pictures.format"),
		run: () => (isPicturePaneOpen() ? setSidePane(null) : openPicturePane()),
	};
	return { crop, format };
}

// The pointer

/** The picture in crop mode, or undefined while none is. */
function pictureInMode(): SelectedObject | undefined {
	const object = onlyPicture();
	return object?.drawing.name === croppedPicture() ? object : undefined;
}

/** What crop mode shows on a page, by its place from 0. */
export function croppingOnPage(page: number) {
	const object = pictureInMode();
	if (object === undefined || object.placed.page !== page) return undefined;
	const { drawing, flipH, flipV } = object;
	return { drawing, flipH, flipV, ...framedPicture(object) };
}

/** A whole picture as it lies on the page, turned with its frame. */
function pictureOnPage({ frame, picture }: FramedPicture): TurnedFrame {
	const { left, top, width, height } = picture;
	return croppedFrame(frame, {
		left,
		top,
		right: frame.width - left - width,
		bottom: frame.height - top - height,
	});
}

/** A drag of the pointer from a point of a page that runs a crop command with what `argumentsFor` makes of how far it goes along the sides of the frame. */
function cropDrag(
	{ session, pressed, from }: { session: HeadlessSession; pressed: MouseEvent; from: PagePoint },
	{ frame }: FramedPicture,
	drag: {
		readonly command: string;
		argumentsFor(by: Point, event: MouseEvent): Arguments;
		show(args: Arguments): TurnedFrame;
	},
): PointerDrag {
	return commandDrag({
		session,
		command: drag.command,
		pressed,
		argumentsAt(to, event) {
			if (to.page !== from.page) return undefined;
			const point = givenPoint(to);
			const way = turnedPoint({ x: point.x - from.x, y: point.y - from.y }, -frame.rotation);
			return drag.argumentsFor(way, event);
		},
		show: (args) => framesPreview(from.page, [drag.show(args)]),
	});
}

/** Starts moving the crop edge whose handle is pressed, or the picture inside its frame. Undefined where the press is on neither, or nothing is in crop mode. */
export function pressCrop(
	session: HeadlessSession,
	pressed: MouseEvent,
	from: PagePoint,
): PointerDrag | undefined {
	const { target } = pressed;
	const object = pictureInMode();
	if (object === undefined || !(target instanceof Element) || pressed.button !== 0)
		return undefined;
	const cropped = framedPicture(object);
	const { frame, picture } = cropped;
	const start = { session, pressed, from };
	const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle;
	const side = HANDLES.find(({ name }) => name === handle)?.side;
	if (side !== undefined) {
		return cropDrag(start, cropped, {
			command: CROP,
			argumentsFor(by, event) {
				const edges = pulledEdges(frame, { side, by, keepsRatio: heldKeys(event).shift });
				return { ...leastShown(edges, picture, frame, LEAST) };
			},
			show: (args) => croppedFrame(frame, givenEdges(args)),
		});
	}
	if (target.closest("[data-crop-picture]") === null) return undefined;
	const { offsetX, offsetY } = lengthsOf(cropped);
	return cropDrag(start, cropped, {
		command: POSITION,
		argumentsFor: ({ x, y }) => ({ offsetX: offsetX + x, offsetY: offsetY + y }),
		show: (args) => pictureOnPage(withPicture(cropped, givenLengths(args))),
	});
}
