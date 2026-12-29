import { turnedPoint } from "../shared/turned-point.ts";
import { t } from "../text.ts";
import { numberWithin } from "./arguments.ts";
import type { PicturePlace } from "./background-removal.ts";
import type { Arguments } from "./command.ts";
import type { PagePoint } from "./hit-test.ts";
import type { Point } from "./page-arguments.ts";
import { type PictureBox, pictureBox } from "./picture-crop.ts";
import { frameOf, type SelectedObject } from "./selected-objects.ts";

/** A picture in its frame, both measured from the corner of that, and how the frame is mirrored. */
interface FramedPicture {
	readonly width: number;
	readonly height: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** Where the whole of the picture stands before it is mirrored. */
	readonly picture: PictureBox;
}

function isWithin(value: number, most: number): boolean {
	return value >= 0 && value <= most;
}

/** The place in a picture under a point of its frame, or undefined for a point outside either. */
function placeUnder(
	{ x, y }: Point,
	{ width, height, flipH, flipV, picture }: FramedPicture,
): PicturePlace | undefined {
	if (!isWithin(x, width) || !isWithin(y, height)) return undefined;
	const across = ((flipH ? width - x : x) - picture.left) / picture.width;
	const down = ((flipV ? height - y : y) - picture.top) / picture.height;
	return isWithin(across, 1) && isWithin(down, 1) ? { across, down } : undefined;
}

/** The place in a selected picture that x and y give, in points from the corner of its frame. Throws where that is no point inside it. */
export function pointInPicture(
	args: Arguments,
	{ drawing, flipH, flipV }: SelectedObject,
): PicturePlace {
	const { width, height } = drawing;
	const picture = pictureBox(drawing);
	const message = t("problem.outside-picture");
	const x = numberWithin(args.x ?? null, [0, width], message) ?? 0;
	const y = numberWithin(args.y ?? null, [0, height], message) ?? 0;
	const place = placeUnder({ x, y }, { width, height, flipH, flipV, picture });
	if (place === undefined) throw new Error(message);
	return place;
}

/** The point of an object's frame under a point of its page, as the frame lies before it is turned. */
export function pointInFrame(object: SelectedObject, point: PagePoint): Point {
	const { left, top, width, height, rotation } = frameOf(object);
	const [halfWidth, halfHeight] = [width / 2, height / 2];
	const fromMiddle = { x: point.x - left - halfWidth, y: point.y - top - halfHeight };
	const { x, y } = turnedPoint(fromMiddle, -rotation);
	return { x: x + halfWidth, y: y + halfHeight };
}

/** Whether a point of a page is on an object, given where that is in the object's frame. */
export function isOnObject(
	{ drawing, placed }: SelectedObject,
	{ page }: PagePoint,
	{ x, y }: Point,
): boolean {
	return placed.page === page && isWithin(x, drawing.width) && isWithin(y, drawing.height);
}
