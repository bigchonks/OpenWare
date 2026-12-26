import { withTransform } from "./change-transforms.ts";
import { type Frame, frameElements } from "./object-frame.ts";
import type { DrawnObject } from "./objects.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** The frame of an object of a size, in the middle of `place` and with its own proportions: as large as fits inside it, or with `Math.max` for `chooseScale` as small as covers it. */
export function fittedFrame(
	{ width, height }: Pick<Frame, "width" | "height">,
	place: Frame,
	chooseScale: (across: number, down: number) => number = Math.min,
): Frame {
	const scale = chooseScale(place.width / (width || 1), place.height / (height || 1));
	const size = { width: width * scale, height: height * scale };
	return {
		left: place.left + (place.width - size.width) / 2,
		top: place.top + (place.height - size.height) / 2,
		...size,
	};
}

/** A table's columns and rows give it its size, so it goes to the corner of its place as large as it is. */
function tableFrame({ width, height }: Frame, { left, top }: Frame): Frame {
	return { left, top, width, height };
}

/** The element of a picture, table or other object without text of its own, upright in the frame `place` of a layout's placeholder. */
export function fitToPlace(object: DrawnObject, place: Frame): XmlElement {
	const frame = object.kind === "table" ? tableFrame(object, place) : fittedFrame(object, place);
	return withTransform(object, (transform) => {
		const { rot: _, ...attributes } = transform.attributes;
		const others = childElements(transform).filter(
			({ name }) => !["a:off", "a:ext"].includes(name),
		);
		return withChildren({ ...transform, attributes }, [...frameElements(frame), ...others]);
	});
}
