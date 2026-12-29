import type { TurnedFrame } from "../shared/turned-point.ts";
import { t } from "../text.ts";
import { optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { selection } from "./document.ts";
import { type Drawing, holdsObject } from "./drawing.ts";
import { type DrawnObject, drawnObjects } from "./drawn-objects.ts";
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
	/** How far it is turned on the page, with the groups around it. */
	readonly rotation: number;
	/** Whether it is mirrored on the page left to right and top to bottom, with the groups around it. */
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** The groups around it, the innermost first. */
	readonly around: readonly DrawnObject[];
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
	const { names } = selected;
	const objects = layout.objects.flatMap((placed) => {
		const page = sizingPageOf(layout, placed.page);
		if (page === undefined || !names.some((name) => holdsObject(placed.drawing, name))) return [];
		return drawnObjects(placed).map(({ drawing, frame, around }) => {
			const { left, top, rotation, flipH, flipV } = frame;
			return { drawing, placed, page, left, top, rotation, flipH, flipV, around };
		});
	});
	return names.flatMap((name) => objects.filter(({ drawing }) => drawing.name === name));
}

/** Whether an object floats on its page by itself, neither in line with text nor in a group. */
export function floats({ drawing, placed }: Pick<SelectedObject, "drawing" | "placed">): boolean {
	return drawing === placed.drawing && drawing.wrapping !== "in-line";
}

/** Whether an object is in a group. */
export function isInside({ around }: Pick<SelectedObject, "around">): boolean {
	return around.length > 0;
}

/** The frame of an object on its page. */
export function frameOf({
	drawing,
	left,
	top,
	rotation = drawing.rotation,
}: Pick<SelectedObject, "drawing" | "left" | "top"> & { readonly rotation?: number }): TurnedFrame {
	const { width, height } = drawing;
	return { left, top, width, height, rotation };
}

/** The selected object whose handle is dragged: the one that the argument `object` names, or else the first. */
export function heldObject(args: Arguments, objects: readonly SelectedObject[]): SelectedObject {
	const name = optionalText(args, "object");
	const held = objects.find(({ drawing }) => name === undefined || drawing.name === name);
	if (held === undefined) throw new Error(t("problem.no-object-selected"));
	return held;
}
