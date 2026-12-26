import { batch } from "solid-js";
import {
	choice,
	finiteNumber,
	optionalFlag,
	optionalNumberFrom,
	SLIDE_REACH,
	slideCoordinate,
} from "../../model/arguments.ts";
import { isAspectLocked, lockAspect } from "../../model/aspect-lock.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { presentation } from "../../model/document.ts";
import { moveObjects, movingObjects } from "../../model/move-objects.ts";
import { selectedObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { placeOnSlide } from "../../model/place-on-slide.ts";
import { LONGEST_SIDE, type ResizedPlace, resizeAndWrap } from "../../model/resize-objects.ts";
import { openTaskPane, PANE_SECTIONS, paneSection } from "../../model/task-pane.ts";
import { turningObjects, turnObjects } from "../../model/turn-objects.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";
import { type GivenSize, type Sides, sizedSides } from "./logic/sized-sides.ts";

/** The points of the slide that a position is measured from. */
const ORIGINS = ["top-left", "centre"] as const;

export type Origin = (typeof ORIGINS)[number];

/** The largest percentage of its length that a scale gives a side. */
export const MOST_SCALE = 10_000;
/** What a scale reads: a percentage of the length that the side has now. */
export const FULL_SCALE = 100;
export { LONGEST_SIDE, SLIDE_REACH };

/** The one value of all of `values`, or null where they differ or there are none. */
function sharedValue<Value>(values: readonly Value[]): Value | null {
	return commonValue(values) ?? null;
}

// Size

/** The size and rotation that the selected objects share, each null where they differ. */
export function sizeShown() {
	const objects = movingObjects();
	return {
		width: sharedValue(objects.map(({ width }) => width)),
		height: sharedValue(objects.map(({ height }) => height)),
		rotation: sharedValue(turningObjects().map(({ rotation }) => rotation)),
		lockAspectRatio: sharedValue(objects.map(isAspectLocked)),
	};
}

/** The size that a command is given. Throws when a part of it is none that an object can have. */
function givenSize(args: Arguments): GivenSize {
	const side = (name: "width" | "height") =>
		optionalNumberFrom(args, name, {
			label: t(`format-shape.${name}`),
			least: 0,
			most: LONGEST_SIDE,
			problem: "problem.range-points",
		});
	const scale = (name: "scaleWidth" | "scaleHeight", label: string) =>
		optionalNumberFrom(args, name, {
			label,
			least: 0,
			most: MOST_SCALE,
			problem: "problem.range",
		});
	return {
		width: side("width"),
		height: side("height"),
		scaleWidth: scale("scaleWidth", t("format-shape.scale-width")),
		scaleHeight: scale("scaleHeight", t("format-shape.scale-height")),
	};
}

function givenRotation(args: Arguments): number | undefined {
	return args.rotation === undefined ? undefined : finiteNumber(args, "rotation");
}

/** Throws when a side is longer than an object can be, as one that follows the other in a locked aspect ratio may become. */
function checkSides({ width, height }: Sides): void {
	for (const [name, side] of [["width", width] as const, ["height", height] as const]) {
		if (side <= LONGEST_SIDE) continue;
		const range = { name: t(`format-shape.${name}`), least: 0, most: LONGEST_SIDE };
		throw new Error(t("problem.range-points", range));
	}
}

/** Where an object lies once it is given a size: its top left corner stays, before it is turned. */
function sizedPlace(object: DrawnObject, size: GivenSize, isLocked: boolean): ResizedPlace {
	const place = placeOnSlide(object);
	const sides = sizedSides(place, size, isLocked);
	checkSides(sides);
	return { ...place, ...sides, flipsH: false, flipsV: false };
}

function setSize(args: Arguments): void {
	const [size, rotation] = [givenSize(args), givenRotation(args)];
	const lock = optionalFlag(args, "lockAspectRatio");
	if ([...Object.values(size), rotation, lock].every((each) => each === undefined)) {
		throw new Error(t("problem.object-size"));
	}
	const places = movingObjects().map((object) => {
		return [object, sizedPlace(object, size, lock ?? isAspectLocked(object))] as const;
	});
	batch(() => {
		resizeAndWrap(new Map(places));
		// Each asks for the objects anew, as the change before made new ones.
		if (lock !== undefined) lockAspect(movingObjects(), lock);
		if (rotation !== undefined) turnObjects((object) => rotation - object.rotation);
	});
}

/** What the Size section reads once `typed` is typed into it. */
function sizeSettings(typed: Arguments): Arguments {
	const { width, height, ...shown } = sizeShown();
	const isLocked = optionalFlag(typed, "lockAspectRatio") ?? shown.lockAspectRatio ?? false;
	const hasSides = width !== null && height !== null;
	const sides = hasSides
		? sizedSides({ width, height }, givenSize(typed), isLocked)
		: { width, height };
	return { scaleWidth: FULL_SCALE, scaleHeight: FULL_SCALE, ...shown, ...typed, ...sides };
}

// Position

/** Where the point that positions are measured from lies on the slide. */
function originPoint(xFrom: Origin, yFrom: Origin) {
	const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
	return { x: xFrom === "centre" ? width / 2 : 0, y: yFrom === "centre" ? height / 2 : 0 };
}

/** The position that the selected objects share, measured from the points given, each part null where they differ. */
export function positionShown(xFrom: Origin, yFrom: Origin) {
	const places = movingObjects().map(placeOnSlide);
	const origin = originPoint(xFrom, yFrom);
	return {
		x: sharedValue(places.map(({ left }) => left - origin.x)),
		y: sharedValue(places.map(({ top }) => top - origin.y)),
	};
}

/** The points that a command measures a position from. */
function givenOrigins(args: Arguments): { xFrom: Origin; yFrom: Origin } {
	return {
		xFrom: choice(args, "xFrom", { choices: ORIGINS, usual: "top-left" }),
		yFrom: choice(args, "yFrom", { choices: ORIGINS, usual: "top-left" }),
	};
}

function setPosition(args: Arguments): void {
	const { xFrom, yFrom } = givenOrigins(args);
	const x = args.x === undefined ? undefined : slideCoordinate(args, "x");
	const y = args.y === undefined ? undefined : slideCoordinate(args, "y");
	if (x === undefined && y === undefined) throw new Error(t("problem.object-position"));
	const origin = originPoint(xFrom, yFrom);
	moveObjects(movingObjects(), (object) => {
		const { left, top } = placeOnSlide(object);
		return {
			x: x === undefined ? 0 : origin.x + x - left,
			y: y === undefined ? 0 : origin.y + y - top,
		};
	});
}

/** What the Position section reads once `typed` is typed into it. */
function positionSettings(typed: Arguments): Arguments {
	const { xFrom, yFrom } = givenOrigins(typed);
	return { ...positionShown(xFrom, yFrom), xFrom, yFrom, ...typed };
}

/** A command that acts on the selected objects that have a place of their own. */
function onPlaced(command: Command): Command {
	return { ...command, disabled: () => movingObjects().length === 0 };
}

export const commands: Commands = {
	"format.shape-pane": {
		run(args) {
			const asked = choice(args, "section", { choices: PANE_SECTIONS, usual: undefined });
			openTaskPane("format-shape", asked ?? paneSection());
		},
		disabled: () => selectedObjects().length === 0,
	},
	"object.size": onPlaced({ run: setSize, dialog: sizeSettings }),
	"object.position": onPlaced({ run: setPosition, dialog: positionSettings }),
};
