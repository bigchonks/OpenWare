import { finiteNumber, givenChoice, optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type Place, placeOnSlide } from "../../model/place-on-slide.ts";
import { flipObjects, turningObjects, turnObjects } from "../../model/turn-objects.ts";
import { centreOf, type Point, turnPoint } from "../../model/turn-point.ts";
import { turnToward } from "./logic/turn-toward.ts";

/** How far Alt and an arrow key turn an object, in degrees. */
const KEY_STEP = 15;
const QUARTER_TURN = 90;

/** A command that acts on the selected objects that turn, and so is disabled while there are none. */
function onTurning(run: Command["run"]): Command {
	return { run, disabled: () => turningObjects().length === 0 };
}

/** How far the selected objects turn with the rotation handle at a point: as far as the backmost of them turns to point there. */
function turnAt(point: Point, snaps: boolean): number {
	const [first] = turningObjects();
	if (first === undefined) return 0;
	const place = placeOnSlide(first);
	return turnToward({ centre: centreOf(place), rotation: place.rotation }, point, snaps);
}

/** Where the selected objects would lie on the slide with the rotation handle dropped at a point. */
export function placesTurned(point: Point, snaps: boolean): Place[] {
	const turn = turnAt(point, snaps);
	return turningObjects().map((object) => {
		const place = placeOnSlide(object);
		return { ...place, rotation: place.rotation + turn };
	});
}

/**
 * Where the backmost selected object's rotation handle would be, with the one of the object named
 * `name` at `point`: object.rotate-drag takes the first, and a person can drag any of them.
 */
export function handlePoint(name: string, point: Point): Point {
	const objects = turningObjects();
	const [first, dragged] = [objects[0], objects.find((object) => object.name === name)];
	if (first === undefined || dragged === undefined) return point;
	const [from, to] = [placeOnSlide(dragged), placeOnSlide(first)];
	const [centre, target] = [centreOf(from), centreOf(to)];
	const turned = turnPoint(point, centre, to.rotation - from.rotation);
	return { x: turned.x - centre.x + target.x, y: turned.y - centre.y + target.y };
}

function dragHandle(args: Arguments): void {
	const point = { x: finiteNumber(args, "toX"), y: finiteNumber(args, "toY") };
	const turn = turnAt(point, optionalFlag(args, "shift") ?? false);
	turnObjects(() => turn);
}

function turnStep(args: Arguments): void {
	const direction = givenChoice(args, "direction", ["right", "left"]);
	turnObjects(() => (direction === "right" ? KEY_STEP : -KEY_STEP));
}

export const commands: Commands = {
	// A drag goes to a point that fits the objects it was made on alone.
	"object.rotate-drag": { ...onTurning(dragHandle), repeats: () => null },
	"object.rotate-step": onTurning(turnStep),
	"arrange.rotate-right": onTurning(() => turnObjects(() => QUARTER_TURN)),
	"arrange.rotate-left": onTurning(() => turnObjects(() => -QUARTER_TURN)),
	"arrange.flip-vertical": onTurning(() => flipObjects("flipV")),
	"arrange.flip-horizontal": onTurning(() => flipObjects("flipH")),
};
