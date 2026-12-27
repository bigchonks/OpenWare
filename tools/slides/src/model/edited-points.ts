import type { SlidesState } from "@openware/tool-sdk/headless";
import { onlySelected } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { everyPoint, outlinePoints, type PointPart } from "./outline-points.ts";
import { placeOnSlide } from "./place-on-slide.ts";
import { pointMode } from "./point-mode.ts";
import { presetOutline } from "./preset-outline.ts";
import { ontoSlide } from "./shape-space.ts";

/** The selected shape or text box, or undefined unless it is all that is selected. */
export function onlyShape(): DrawnObject | undefined {
	const object = onlySelected();
	return object?.kind === "shape" || object?.kind === "text-box" ? object : undefined;
}

/** The shape whose points are being edited, or undefined while none is. */
export function pointedShape(): DrawnObject | undefined {
	return pointMode() ? onlyShape() : undefined;
}

/** The points of a shape's outline, from the top-left corner of its frame before it is flipped and turned. */
export function shapePoints({ geometry, width, height }: DrawnObject): PointPart[] {
	return outlinePoints(presetOutline({ ...geometry, width, height }));
}

/** The shape whose points are being edited and where they lie on the slide, or null while none is. */
export function editedPoints(): SlidesState["editPoints"] {
	const object = pointedShape();
	if (object === undefined) return null;
	const place = placeOnSlide(object);
	const points = everyPoint(shapePoints(object)).map(({ at }) => ontoSlide(at, object, place));
	return { object: object.name, points };
}
