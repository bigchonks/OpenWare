import { createSignal } from "solid-js";
import type { Command, Commands } from "../../model/command.ts";
import { presentation } from "../../model/document.ts";
import { moveObjects, movingObjects } from "../../model/move-objects.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { placeOnSlide } from "../../model/place-on-slide.ts";
import { spanAround } from "../../model/span-around.ts";
import { boundsOf } from "../../shared/bounds-of.ts";
import { type AlignEdge, alignedStart } from "./logic/aligned-start.ts";
import { distributedStarts } from "./logic/distributed-starts.ts";

/** What objects are lined up with: the slide, or the span of the selected objects. */
export type AlignTo = "slide" | "selected";

/** The direction objects move in: across the slide or down it. */
type Axis = "across" | "down";

type Span = ReturnType<typeof spanAround>;

/** The fewest objects that have others between the outermost two. */
const FEWEST_BETWEEN = 3;

const [choice, setChoice] = createSignal<AlignTo>("slide");

/** Starts with Align to Slide chosen, as a new session does. */
export function resetAlignTo(): void {
	setChoice("slide");
}

/** What objects are lined up with now. A single object has only the slide. */
export function alignTo(): AlignTo {
	return movingObjects().length < 2 ? "slide" : choice();
}

/** The part of an axis of the slide that an object takes up as it is drawn. */
function spanOf(object: DrawnObject, axis: Axis): Span {
	const { left, top, width, height } = boundsOf(placeOnSlide(object));
	return axis === "across" ? { start: left, size: width } : { start: top, size: height };
}

function slideSpan(axis: Axis): Span {
	const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
	return { start: 0, size: axis === "across" ? width : height };
}

/** Moves the selected objects along an axis to where `startsOf` puts them. */
function moveAlong(axis: Axis, startsOf: (spans: readonly Span[]) => readonly number[]): void {
	const objects = movingObjects();
	const spans = objects.map((object) => spanOf(object, axis));
	const starts = startsOf(spans);
	const lengths = new Map(
		objects.map((object, index) => {
			const from = spans[index]?.start ?? 0;
			return [object, (starts[index] ?? from) - from];
		}),
	);
	moveObjects(objects, (object) => {
		const length = lengths.get(object) ?? 0;
		return axis === "across" ? { x: length, y: 0 } : { x: 0, y: length };
	});
}

function align(axis: Axis, edge: AlignEdge): void {
	moveAlong(axis, (spans) => {
		const area = alignTo() === "slide" ? slideSpan(axis) : spanAround(spans);
		return spans.map((span) => alignedStart(span, area, edge));
	});
}

function distribute(axis: Axis): void {
	const area = alignTo() === "slide" ? slideSpan(axis) : undefined;
	moveAlong(axis, (spans) => distributedStarts(spans, area));
}

function aligning(axis: Axis, edge: AlignEdge): Command {
	return { run: () => align(axis, edge), disabled: () => movingObjects().length === 0 };
}

function distributing(axis: Axis): Command {
	return {
		run: () => distribute(axis),
		disabled: () => {
			const fewest = alignTo() === "slide" ? 1 : FEWEST_BETWEEN;
			return movingObjects().length < fewest;
		},
	};
}

function choosing(chosen: AlignTo, fewest: number): Command {
	return { run: () => setChoice(chosen), disabled: () => movingObjects().length < fewest };
}

export const commands: Commands = {
	"arrange.align-left": aligning("across", "start"),
	"arrange.align-centre": aligning("across", "middle"),
	"arrange.align-right": aligning("across", "end"),
	"arrange.align-top": aligning("down", "start"),
	"arrange.align-middle": aligning("down", "middle"),
	"arrange.align-bottom": aligning("down", "end"),
	"arrange.distribute-horizontally": distributing("across"),
	"arrange.distribute-vertically": distributing("down"),
	"arrange.align-to-slide": choosing("slide", 1),
	"arrange.align-selected": choosing("selected", 2),
};
