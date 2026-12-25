import type { TurnedFrame } from "../shared/turned-point.ts";
import { t } from "../text.ts";
import { optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { selection } from "./document.ts";
import { type Drawing, drawingNamed } from "./drawing.ts";
import type { Layout, PlacedObject } from "./layout.ts";
import type { SizingPage } from "./relative-size.ts";

/** A selected object as large as it is on its page. */
export interface SelectedObject {
	readonly drawing: Drawing;
	/** The outermost object it is in, or itself. */
	readonly placed: PlacedObject;
	readonly page: SizingPage;
	/** Its corner on the page before it is turned, in points. */
	readonly left: number;
	readonly top: number;
}

/** A page of a layout, by its place from 0, as sizes and positions are measured on it. */
export function sizingPageOf({ pages }: Layout, number: number): SizingPage | undefined {
	const page = pages[number];
	// Pages count from 0 here, so the second one is even.
	return page && { ...page, isEven: number % 2 === 1 };
}

/** The selected objects in the order of the selection, each on the first page that shows it. */
export function selectedObjects(layout: Layout): SelectedObject[] {
	const selected = selection();
	if (selected.kind !== "objects") return [];
	return selected.names.flatMap((name) =>
		layout.objects.flatMap((placed) => {
			const drawing = drawingNamed(placed.drawing, name);
			const page = sizingPageOf(layout, placed.page);
			if (drawing === undefined || page === undefined) return [];
			const left = placed.left + drawing.left - placed.drawing.left;
			const top = placed.top + drawing.top - placed.drawing.top;
			return [{ drawing, placed, page, left, top }];
		}),
	);
}

/** Whether an object floats on its page by itself, neither in line with text nor in a group. */
export function floats({ drawing, placed }: Pick<SelectedObject, "drawing" | "placed">): boolean {
	return drawing === placed.drawing && drawing.wrapping !== "in-line";
}

/** The frame of an object on its page. */
export function frameOf({
	drawing,
	left,
	top,
}: Pick<SelectedObject, "drawing" | "left" | "top">): TurnedFrame {
	const { width, height, rotation } = drawing;
	return { left, top, width, height, rotation };
}

/** The selected object whose handle is dragged: the one that the argument `object` names, or else the first. */
export function heldObject(args: Arguments, objects: readonly SelectedObject[]): SelectedObject {
	const name = optionalText(args, "object");
	const held = objects.find(({ drawing }) => name === undefined || drawing.name === name);
	if (held === undefined) throw new Error(t("problem.no-object-selected"));
	return held;
}
