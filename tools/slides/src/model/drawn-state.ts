import type { SlidesDrawnObject } from "@openware/tool-sdk/headless";
import type { ObjectLooks } from "./object-looks.ts";
import type { DrawnObject } from "./objects.ts";

/** How an object is drawn at a moment, as the session's state tells it. */
export function drawnState(
	{ name, left, top, width, height }: DrawnObject,
	{ object, shape, paragraphs }: ObjectLooks,
): SlidesDrawnObject {
	return {
		name,
		opacity: object.opacity * shape.opacity,
		left: left + object.moveX + shape.moveX + (width * (1 - object.scaleX * shape.scaleX)) / 2,
		top: top + object.moveY + shape.moveY + (height * (1 - object.scaleY * shape.scaleY)) / 2,
		paragraphs: paragraphs.map(({ opacity }) => object.opacity * opacity),
	};
}
