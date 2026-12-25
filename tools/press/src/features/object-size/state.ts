import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, flag, optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import type { CommandState } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { type Drawing, drawingNamed } from "../../model/drawing.ts";
import type { PlacedObject } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { originalSize } from "../../model/original-size.ts";
import {
	lengthOnPage,
	type RelativeSize,
	relativeLength,
	type SizingPage,
} from "../../model/relative-size.ts";
import { type ObjectSize, sizeObjects } from "../../model/size-objects.ts";
import { currentLayout } from "../../model/state.ts";
import { t } from "../../text.ts";
import { newSize } from "./logic/new-size.ts";

const SIZE = "object.size";

/** The longest side of an object in points: 55.88 cm. */
export const MOST_POINTS = 1584;

/** How far rounding may take a side past that. */
const ROUNDING = 1e-6;

export const LEAST_SCALE = 1;
export const MOST_SCALE = 10_000;

/** The rotations that can be typed, in degrees either way. */
export const MOST_DEGREES = 3600;

const FULL_TURN = 360;

/** What relative sizes are a percentage of, each with its name in files. */
const RELATIVE_FROM = {
	margin: "margin",
	page: "page",
	"top-margin": "topMargin",
	"bottom-margin": "bottomMargin",
	"left-margin": "leftMargin",
	"right-margin": "rightMargin",
	"inside-margin": "insideMargin",
	"outside-margin": "outsideMargin",
} as const;

export type RelativeTo = keyof typeof RELATIVE_FROM;

/** What tells the two sides of an object apart in the command's settings and in files. */
export const SIDES = {
	height: {
		axis: "V",
		relative: "relativeHeight",
		relativeTo: "heightRelativeTo",
		scale: "scaleHeight",
		choices: ["margin", "page", "top-margin", "bottom-margin", "inside-margin", "outside-margin"],
	},
	width: {
		axis: "H",
		relative: "relativeWidth",
		relativeTo: "widthRelativeTo",
		scale: "scaleWidth",
		choices: ["margin", "page", "left-margin", "right-margin", "inside-margin", "outside-margin"],
	},
} as const;

export type Side = keyof typeof SIDES;

// What is selected

/** A selected object as large as it is on its page. */
interface ChosenObject {
	readonly drawing: Drawing;
	readonly placed: PlacedObject;
	readonly page: SizingPage;
	/** The size its picture file gives it, or undefined for an object that is no picture. */
	readonly original: { readonly width: number; readonly height: number } | undefined;
}

function chosenObjects(): ChosenObject[] {
	const selected = selection();
	if (selected.kind !== "objects") return [];
	const { document, objects, pages } = currentLayout();
	return selected.names.flatMap((name) =>
		objects.flatMap((placed) => {
			const drawing = drawingNamed(placed.drawing, name);
			const page = pages[placed.page];
			if (drawing === undefined || page === undefined) return [];
			const original = originalSize(document.pack, drawing);
			// Pages count from 0 here, so the second one is even.
			return [{ drawing, placed, original, page: { ...page, isEven: placed.page % 2 === 1 } }];
		}),
	);
}

/** Whether an object floats on its page by itself, as one that follows the page has to. */
function floats({ drawing, placed }: ChosenObject): boolean {
	return drawing === placed.drawing && drawing.wrapping !== "in-line";
}

// What the arguments ask for

/** The number an argument holds, or undefined when it is left out. Throws the problem `message` when it holds anything else or is out of range. */
function numberWithin(
	value: unknown,
	[least, most]: readonly [number, number],
	message: string,
): number | undefined {
	if (value === undefined) return undefined;
	if (typeof value === "number" && value >= least && value <= most) return value;
	throw new Error(message);
}

function sizeProblem(): string {
	return t("problem.object-size", { most: MOST_POINTS });
}

/** What is asked of one side of an object. */
interface AskedSide {
	readonly length: number | undefined;
	readonly percent: number | undefined;
	readonly from: RelativeTo | undefined;
	readonly scale: number | undefined;
}

function askedSide(args: Arguments, side: Side): AskedSide {
	const { relative, relativeTo, scale, choices } = SIDES[side];
	const scaleProblem = t("problem.object-scale", { least: LEAST_SCALE, most: MOST_SCALE });
	return {
		length: numberWithin(args[side], [0, MOST_POINTS], sizeProblem()),
		percent: numberWithin(args[relative], [0, Number.MAX_VALUE], sizeProblem()),
		from: choice<RelativeTo, undefined>(args, relativeTo, { choices, usual: undefined }),
		scale: numberWithin(args[scale], [LEAST_SCALE, MOST_SCALE], scaleProblem),
	};
}

function askedRotation({ rotation }: Arguments): number | undefined {
	const range = { least: -MOST_DEGREES, most: MOST_DEGREES };
	const degrees = numberWithin(
		rotation,
		[range.least, range.most],
		t("problem.number-between", range),
	);
	return degrees === undefined ? undefined : ((degrees % FULL_TURN) + FULL_TURN) % FULL_TURN;
}

interface AskedSize {
	readonly width: AskedSide;
	readonly height: AskedSide;
	readonly rotation: number | undefined;
	readonly keepsRatio: boolean | undefined;
	/** Whether a picture is scaled from the size its file gives it. */
	readonly fromOriginal: boolean;
	readonly reset: boolean;
}

function askedSize(args: Arguments): AskedSize {
	return {
		width: askedSide(args, "width"),
		height: askedSide(args, "height"),
		rotation: askedRotation(args),
		keepsRatio: optionalFlag(args, "lockAspectRatio"),
		fromOriginal: optionalFlag(args, "relativeToOriginal") ?? true,
		reset: flag(args, "reset"),
	};
}

// The size an object gets

/** What a side is asked to follow on the page: with a percentage or another thing to follow alone, the rest stays as the object has it. */
function askedRelative(asked: AskedSide, own: RelativeSize | undefined): RelativeSize | undefined {
	const percent = asked.percent ?? (asked.from === undefined ? undefined : own?.percent);
	if (percent === undefined) return undefined;
	return { percent, from: RELATIVE_FROM[asked.from ?? "page"] };
}

/** What the sides of an object are asked to follow. A length or scale given sets a side by itself. */
function askedRelatives({ drawing }: ChosenObject, { width, height }: AskedSize) {
	const setsLength = (side: AskedSide) =>
		side.percent === undefined && (side.length ?? side.scale) !== undefined;
	return {
		width: setsLength(width) ? undefined : askedRelative(width, drawing.relativeWidth),
		height: setsLength(height) ? undefined : askedRelative(height, drawing.relativeHeight),
	};
}

/** The size that the scales of an object are percentages of. */
function scaleBasis({ drawing, original }: ChosenObject, { fromOriginal, reset }: AskedSize) {
	return (fromOriginal || reset ? original : undefined) ?? drawing;
}

function checkedLength(length: number): number {
	if (length >= 0 && length <= MOST_POINTS + ROUNDING) return length;
	throw new Error(sizeProblem());
}

type Relatives = ReturnType<typeof askedRelatives>;

/** The length in points that a side is asked to have: its share of the page now, for one that follows that. */
function askedLength(side: Side, asked: AskedSize, relatives: Relatives, page: SizingPage) {
	const relative = relatives[side];
	if (relative === undefined) return asked[side].length;
	return relativeLength(SIDES[side].axis, relative, page);
}

/** A side of an object: its length in points, and what that follows on the page, if anything. */
interface OwnSide {
	readonly length: number;
	readonly relative: RelativeSize | undefined;
}

/** A side of an object as it becomes: a new length and what that follows, or both as they are. */
function sizedSide(
	length: number | undefined,
	relative: RelativeSize | undefined,
	own: OwnSide,
): OwnSide {
	return length === undefined ? own : { length: checkedLength(length), relative };
}

/** The sides that an object gets. */
function sidesFor(object: ChosenObject, asked: AskedSize, keepsRatio: boolean) {
	const { drawing, original, page } = object;
	const relatives = askedRelatives(object, asked);
	const isFollowing = (relatives.width ?? relatives.height) !== undefined;
	if (isFollowing && !floats(object)) throw new Error(t("problem.relative-size"));
	const start = asked.reset ? original : undefined;
	const { width, height } = newSize({
		from: start ?? drawing,
		isReset: start !== undefined,
		basis: scaleBasis(object, asked),
		asked: {
			width: askedLength("width", asked, relatives, page),
			height: askedLength("height", asked, relatives, page),
			scaleWidth: asked.width.scale,
			scaleHeight: asked.height.scale,
		},
		keepsRatio,
	});
	const ownWidth = { length: drawing.width, relative: drawing.relativeWidth };
	const ownHeight = { length: drawing.height, relative: drawing.relativeHeight };
	return {
		width: sizedSide(width, relatives.width, ownWidth),
		height: sizedSide(height, relatives.height, ownHeight),
	};
}

/** The size and rotation that an object gets. Throws when it cannot have them. */
function sizeFor(object: ChosenObject, asked: AskedSize): ObjectSize {
	const { drawing, original } = object;
	const keepsRatio = asked.keepsRatio ?? drawing.keepsRatio;
	const { width, height } = sidesFor(object, asked, keepsRatio);
	const isReset = asked.reset && original !== undefined;
	return {
		...{ width: width.length, relativeWidth: width.relative },
		...{ height: height.length, relativeHeight: height.relative },
		rotation: asked.rotation ?? (isReset ? 0 : drawing.rotation),
		keepsRatio,
	};
}

// The command

function takesNoSize(): boolean {
	return isReadOnly() || selection().kind !== "objects";
}

function sizeSelected(args: Arguments): void {
	const asked = askedSize(args);
	const objects = chosenObjects();
	if (objects.length === 0 || Object.keys(args).length === 0) return;
	const sized = objects.map((object) => ({
		drawing: object.drawing,
		story: object.placed.anchored.paragraph.story,
		size: sizeFor(object, asked),
	}));
	applyEdit({
		name: t("object-size.menu"),
		pack: sizeObjects(currentDocument(), sized),
		selection: selection(),
		repeat: () => {
			if (!takesNoSize()) sizeSelected(args);
		},
	});
}

/** What the Size tab shows. A relative size is undefined for a side with a length of its own. */
export interface SizeSettings {
	readonly width: number;
	readonly height: number;
	readonly relativeWidth: number | undefined;
	readonly relativeHeight: number | undefined;
	readonly widthRelativeTo: RelativeTo;
	readonly heightRelativeTo: RelativeTo;
	readonly rotation: number;
	readonly scaleWidth: number;
	readonly scaleHeight: number;
	readonly lockAspectRatio: boolean;
	readonly relativeToOriginal: boolean;
}

function percentOf(length: number, whole: number): number {
	return whole === 0 ? 100 : (100 * length) / whole;
}

/** What a side follows as its list shows it: what is chosen there, or else what the object follows. */
function shownRelativeTo(asked: AskedSide, own: RelativeSize | undefined): RelativeTo {
	const isOwn = (name: RelativeTo) => RELATIVE_FROM[name] === own?.from;
	const names = [...SIDES.height.choices, ...SIDES.width.choices];
	return asked.from ?? names.find(isOwn) ?? "page";
}

/** What the Size tab shows for the first selected object once `typed` is set in it. Throws when that is no size the object can have. */
export function sizeSettings(typed: Arguments): SizeSettings {
	const [object] = chosenObjects();
	if (object === undefined) throw new Error(t("problem.no-object-selected"));
	const asked = askedSize(typed);
	const size = sizeFor(object, asked);
	const basis = scaleBasis(object, asked);
	return {
		width: size.width,
		height: size.height,
		relativeWidth: size.relativeWidth?.percent,
		relativeHeight: size.relativeHeight?.percent,
		widthRelativeTo: shownRelativeTo(asked.width, size.relativeWidth),
		heightRelativeTo: shownRelativeTo(asked.height, size.relativeHeight),
		rotation: size.rotation,
		scaleWidth: percentOf(size.width, basis.width),
		scaleHeight: percentOf(size.height, basis.height),
		lockAspectRatio: size.keepsRatio,
		relativeToOriginal: asked.fromOriginal,
	};
}

const size: Command = {
	run: sizeSelected,
	disabled: takesNoSize,
	dialog: (typed) => ({ ...sizeSettings(typed) }),
};

export const commands: Commands = { [SIZE]: size };

// The Layout dialog

/** Whether the Layout dialog is open. */
const [settingLayout, setSettingLayout] = createSignal(false);

export { settingLayout };

export function closeLayout(): void {
	setSettingLayout(false);
}

/** Sets what is typed in the dialog, which stays open on a problem. */
export async function acceptLayout(session: HeadlessSession, typed: Arguments): Promise<void> {
	try {
		await session.run(SIZE, typed);
		closeLayout();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** The kinds of object that do not turn. */
const LEVEL: ReadonlySet<string> = new Set(["chart", "smartart", "canvas", "other"]);

/** What the selected objects can be given in the Size tab. */
export function sizeChoices() {
	const objects = chosenObjects();
	return {
		canFollowPage: objects.every(floats),
		canTurn: objects.some(({ drawing }) => !LEVEL.has(drawing.kind)),
		/** The size of the first object's picture file, where every object is a picture. */
		original: objects.every(({ original }) => original !== undefined)
			? objects[0]?.original
			: undefined,
	};
}

/** The percentage that a side of the first selected object is now of what it may follow. */
export function percentOnPage(side: Side, relativeTo: RelativeTo, length: number): number {
	const [object] = chosenObjects();
	if (object === undefined) return 100;
	const whole = lengthOnPage(SIDES[side].axis, RELATIVE_FROM[relativeTo], object.page);
	return Math.round(percentOf(length, whole));
}

/** Opens the Layout dialog, from the menu of the selected object and from the one a right-click on it opens. */
export function layoutActions({ disabled }: CommandState) {
	const menu: MenuAction = {
		label: t("object-size.menu"),
		disabled: disabled.includes(SIZE),
		run: () => setSettingLayout(true),
	};
	return { menu, context: () => (selection().kind === "objects" ? [menu] : []) };
}
