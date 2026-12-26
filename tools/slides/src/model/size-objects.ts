import { batch } from "solid-js";
import { t } from "../text.ts";
import { optionalNumberFrom } from "./arguments.ts";
import { isAspectLocked, lockAspect } from "./aspect-lock.ts";
import type { Arguments } from "./command.ts";
import type { DrawnObject } from "./objects.ts";
import { placeOnSlide } from "./place-on-slide.ts";
import { LONGEST_SIDE, type ResizedPlace, resizeAndWrap } from "./resize-objects.ts";
import { type GivenSize, type Sides, sizedSides } from "./sized-sides.ts";

/** A size to give objects, and whether they keep their proportions from then on. What is left out stays. */
interface Sizing {
	readonly size: GivenSize;
	readonly lock: boolean | undefined;
}

/** The length in points that an argument holds for a field named `label`. Throws when no object can be as long. */
export function givenLength(args: Arguments, name: string, label: string): number | undefined {
	return optionalNumberFrom(args, name, {
		label,
		least: 0,
		most: LONGEST_SIDE,
		problem: "problem.range-points",
	});
}

/** The width and height that a command is given. */
export function givenSides(args: Arguments): Pick<GivenSize, "width" | "height"> {
	return {
		width: givenLength(args, "width", t("format-shape.width")),
		height: givenLength(args, "height", t("format-shape.height")),
	};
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
function sizedPlace(object: DrawnObject, { size, lock }: Sizing): ResizedPlace {
	const place = placeOnSlide(object);
	const sides = sizedSides(place, size, lock ?? isAspectLocked(object));
	checkSides(sides);
	return { ...place, ...sides, flipsH: false, flipsV: false };
}

/** Gives objects of the current slide a size, as one change. `chosen` is asked for them again after each part of it, which makes new ones. */
export function sizeObjects(chosen: () => readonly DrawnObject[], sizing: Sizing): void {
	const { lock } = sizing;
	const places = chosen().map((object) => [object, sizedPlace(object, sizing)] as const);
	batch(() => {
		resizeAndWrap(new Map(places));
		if (lock !== undefined) lockAspect(chosen(), lock);
	});
}
