import {
	currentDocument,
	hasUnsavedChanges,
	isReadOnly,
	refreshPackage,
	selection,
} from "./document.ts";
import type { FittedObject } from "./layout.ts";
import { MOST_POINTS, type SizedObject, sizeObjects } from "./size-objects.ts";
import { currentLayout } from "./state.ts";

/** How much longer or shorter than its text a side may be, as files round what they hold, in points. */
const ROUNDING = 0.05;

/** An object as large as its text makes it, its other side as it was. */
function fittedSize({ placed, drawing, side, length }: FittedObject): SizedObject {
	const { width, height, rotation, flipH, flipV, keepsRatio } = drawing;
	const { relativeWidth, relativeHeight } = drawing;
	const size = {
		...{ width, height, rotation, flipH, flipV, keepsRatio },
		...{ relativeWidth, relativeHeight },
		...(side === "width"
			? { width: length, relativeWidth: undefined }
			: { height: length, relativeHeight: undefined }),
	};
	return { placed, drawing, size };
}

/** Has the shapes that are resized to fit their text follow it, but for those of a document nobody has changed. Tells whether any changed, which may move the text. */
export function followText(): boolean {
	if (isReadOnly() || !hasUnsavedChanges()) return false;
	const layout = currentLayout();
	const sized = layout.fitted
		.map((object) => ({ ...object, length: Math.min(object.length, MOST_POINTS) }))
		.filter(({ drawing, side, length }) => Math.abs(drawing[side] - length) > ROUNDING)
		.map(fittedSize);
	if (sized.length === 0) return false;
	refreshPackage(sizeObjects(layout, currentDocument(), sized), selection());
	return true;
}
