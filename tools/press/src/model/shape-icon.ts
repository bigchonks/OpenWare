import { arrowedLine } from "./arrowed-line.ts";
import { isOpenPath, type OutlinePath, pathData } from "./outline-path.ts";
import { presetOutline } from "./preset-outline.ts";
import { type GalleryShape, galleryShape, type ShapeId } from "./shape-gallery.ts";

/** A small line drawing: its SVG viewBox and paths. */
export interface LineDrawing {
	readonly box: string;
	readonly paths: readonly string[];
}

/** The size of a shape in its picture, in pixels, and the room around it. */
const SIZE = { width: 22, height: 18 };
const ROOM = 3;

/** The letter in the picture of a text box. */
const LETTER = "M7.5 14L11 4L14.5 14M8.7 10.5L13.3 10.5";

/** The lines of text in the picture of a callout without a border, whose box could not be seen. */
const TEXT_LINES = "M2 4L20 4M2 9L20 9M2 14L14 14";

const NO_ARROW = { type: "none", width: "med", length: "med" };
const ARROW = { ...NO_ARROW, type: "arrow" };

/** The viewBox that shows a shape's frame and all that is drawn outside of it. */
function boxAround(paths: readonly OutlinePath[]): string {
	const drawn = paths.flatMap((path) => path.flatMap((step) => step.points));
	const across = [0, SIZE.width, ...drawn.map(([x]) => x)];
	const down = [0, SIZE.height, ...drawn.map(([, y]) => y)];
	const [left, top] = [Math.min(...across), Math.min(...down)];
	const [width, height] = [Math.max(...across) - left, Math.max(...down) - top];
	return [left - ROOM, top - ROOM, width + 2 * ROOM, height + 2 * ROOM].join(" ");
}

function drawIcon({ preset, arrows = "none", isTextBox, isOpen }: GalleryShape): LineDrawing {
	const line = {
		width: 1,
		startArrow: arrows === "both" ? ARROW : NO_ARROW,
		endArrow: arrows === "none" ? NO_ARROW : ARROW,
	};
	const parts = presetOutline({ preset, adjustments: {}, ...SIZE });
	const paths = parts
		.filter((part) => part.isStroked)
		.flatMap((part) => {
			const { path, heads } = arrowedLine(part.path, line);
			return [path, ...heads.map((head) => head.path)];
		});
	const isBare = !isOpen && parts.some((part) => part.isFilled) && paths.every(isOpenPath);
	const texts = [...(isTextBox ? [LETTER] : []), ...(isBare ? [TEXT_LINES] : [])];
	return { box: boxAround(paths), paths: [...paths.map(pathData), ...texts] };
}

const drawn = new Map<ShapeId, LineDrawing>();

/** The picture of a shape in the gallery. */
export function shapeIcon(id: ShapeId): LineDrawing {
	const icon = drawn.get(id) ?? drawIcon(galleryShape(id));
	drawn.set(id, icon);
	return icon;
}
