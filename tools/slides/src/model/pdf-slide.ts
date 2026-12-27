import { alternativeText, isDecorative } from "./alternative-text.ts";
import { depthView, viewMatrix } from "./depth.ts";
import { type DrawnFill, NO_FILL } from "./fill.ts";
import { moved, scaled, turned } from "./matrix.ts";
import type { DrawnObject } from "./objects.ts";
import { drawEffects } from "./pdf-effects.ts";
import { drawFill } from "./pdf-fill.ts";
import { type Backdrop, drawShape, hasShape } from "./pdf-shape.ts";
import { drawTable } from "./pdf-table.ts";
import { drawLines, drawText } from "./pdf-text.ts";
import { ownText, plainParagraph } from "./plain-paragraph.ts";
import type { SlideDrawing } from "./presentation.ts";
import { drawFrame, rectanglePath, type SheetCanvas } from "./sheet-canvas.ts";
import type { DrawnTable } from "./table.ts";
import { layOutText } from "./text-layout.ts";

interface Size {
	readonly width: number;
	readonly height: number;
}

/** The kinds of object that Slides shows only the place of. */
const PLACES: ReadonlySet<string> = new Set([
	"chart",
	"smartart",
	"audio",
	"video",
	"ink",
	"other",
]);

const TITLES: ReadonlySet<string> = new Set(["title", "ctrTitle"]);

/** The colour of the frames that Slides draws of its own, and how thin they are, in points. */
const FRAME_COLOUR = "#000000";
const FRAME_LINE = { width: 0.75 };

/** The size of the name that stands for an object Slides does not draw, in points. */
const NAME_SIZE = 16;

async function drawBackground(canvas: SheetCanvas, fill: DrawnFill, size: Size): Promise<void> {
	const area = { left: 0, top: 0, ...size };
	const page = rectanglePath(0, 0, size.width, size.height);
	await drawFill(canvas, page, fill, { ...area, isPage: true });
}

/** The place of an object that Slides keeps but does not draw: its name in a dashed frame. */
async function drawPlace(canvas: SheetCanvas, { name, width, height }: DrawnObject): Promise<void> {
	const line = { ...FRAME_LINE, dashes: [3, 3] };
	await canvas.decoration(() =>
		drawFrame(canvas, { left: 0, top: 0, width, height }, FRAME_COLOUR, line),
	);
	const text = ownText([plainParagraph(name, { size: NAME_SIZE, align: "ctr" })]);
	const { lines, height: used } = await layOutText(text, width);
	await canvas.apart(async () => {
		canvas.transform(moved(0, (height - used) / 2));
		await drawLines(canvas, lines, "P");
	});
}

/** What stands for the fills of a table's cells where the table casts a shadow. */
const TABLE_FILL: DrawnFill = {
	...NO_FILL,
	kind: "solid",
	colour: { hex: "#000000", theme: null, transparency: 0 },
};

/** Whether nothing shows through a table, so that its shadow is that of a rectangle. */
function isOpaque({ background, cells }: DrawnTable): boolean {
	return background.kind !== "none" || cells.flat().every(({ fill }) => fill.kind !== "none");
}

/** Draws the text and the table or shape of an object that is no group. `turn` is how far it is turned on the slide, in degrees. */
async function drawContent(
	canvas: SheetCanvas,
	object: DrawnObject,
	backdrop: Backdrop,
	turn: number,
): Promise<void> {
	if (PLACES.has(object.kind)) {
		await drawPlace(canvas, object);
		return;
	}
	if (hasShape(object)) {
		await canvas.decoration(() => drawEffects(canvas, object, turn));
		const draw = () => drawShape(canvas, object, backdrop);
		if (object.kind === "picture") await canvas.content({ role: "Figure" }, draw);
		else await canvas.decoration(draw);
	}
	if (object.table !== null) {
		if (isOpaque(object.table)) {
			await canvas.decoration(() => drawEffects(canvas, { ...object, fill: TABLE_FILL }, turn));
		}
		await drawTable(canvas, object.table);
	}
	if (object.text === null) return;
	const role = TITLES.has(object.placeholder ?? "") ? "H1" : "P";
	const { width, height, flipV } = object;
	await drawText(canvas, object.text, { width, height, isUpsideDown: flipV, role });
}

/** Draws as what an object is to assistive technologies: a figure where it has alternative text, and nothing where it is decorative. */
async function drawAsMarked(
	canvas: SheetCanvas,
	{ source }: DrawnObject,
	draw: () => Promise<void>,
): Promise<void> {
	const alt = alternativeText(source).trim();
	if (isDecorative(source)) await canvas.decoration(draw);
	else if (alt !== "") await canvas.content({ role: "Figure", alt }, draw);
	else await draw();
}

/** Draws with an object's top left as the origin, turned as the object is, and as its 3-D rotation shows it from far away. `origin` is the corner of the group holding it. */
async function inFrame(
	canvas: SheetCanvas,
	{ source, left, top, width, height, rotation }: DrawnObject,
	origin: { readonly left: number; readonly top: number },
	draw: () => Promise<void>,
): Promise<void> {
	const view = depthView(source);
	await canvas.apart(async () => {
		canvas.transform(moved(left - origin.left, top - origin.top));
		if (rotation !== 0) canvas.transform(turned(rotation, width / 2, height / 2));
		if (view !== null) canvas.transform(viewMatrix(view, { width, height }));
		await draw();
	});
}

/** Draws objects back to front, with the objects in groups. `origin` is the corner of the group holding them, and how far it is turned. */
export async function drawObjects(
	canvas: SheetCanvas,
	objects: readonly DrawnObject[],
	backdrop: Backdrop,
	origin = { left: 0, top: 0, turn: 0 },
): Promise<void> {
	for (const object of objects) {
		if (object.hidden) continue;
		const turn = origin.turn + object.rotation;
		const draw = () =>
			object.kind === "group"
				? drawObjects(canvas, object.children, backdrop, { ...object, turn })
				: drawContent(canvas, object, backdrop, turn);
		await inFrame(canvas, object, origin, () => drawAsMarked(canvas, object, draw));
	}
}

/** Draws a slide or a page of notes without its objects, and gives what they have behind them. */
export async function drawBehind(
	canvas: SheetCanvas,
	{ background, behind }: Pick<SlideDrawing, "background" | "behind">,
	size: Size,
): Promise<Backdrop> {
	const backdrop = {
		place: canvas.place(),
		draw: () => drawBackground(canvas, background, size),
	};
	await canvas.decoration(async () => {
		await backdrop.draw();
		await drawObjects(canvas, behind, backdrop);
	});
	return backdrop;
}

/** Where a slide is drawn on a page, in points, and how. */
export interface SlidePlace {
	readonly left: number;
	readonly top: number;
	/** How large a point of the slide is drawn. */
	readonly scale: number;
	/** Whether a thin border goes round it. */
	readonly hasFrame: boolean;
}

/** Draws a slide as the show does, `size` points large before it is scaled. */
export async function drawSlide(
	canvas: SheetCanvas,
	slide: SlideDrawing,
	size: Size,
	{ left, top, scale, hasFrame }: SlidePlace,
): Promise<void> {
	await canvas.group({ role: "Sect" }, () =>
		canvas.apart(async () => {
			canvas.transform(moved(left, top));
			canvas.transform(scaled(scale));
			canvas.clip(rectanglePath(0, 0, size.width, size.height));
			const backdrop = await drawBehind(canvas, slide, size);
			await drawObjects(canvas, slide.objects, backdrop);
		}),
	);
	if (!hasFrame) return;
	// Inside of the edge, as a slide may be as large as its page.
	const inset = FRAME_LINE.width / 2;
	const frame = {
		left: left + inset,
		top: top + inset,
		width: size.width * scale - 2 * inset,
		height: size.height * scale - 2 * inset,
	};
	await canvas.decoration(() => drawFrame(canvas, frame, FRAME_COLOUR, FRAME_LINE));
}

/** Draws lines to write on over a rectangle, the last along its bottom. */
export async function drawRules(
	canvas: SheetCanvas,
	{ left, top, width, height }: Size & { readonly left: number; readonly top: number },
	count: number,
): Promise<void> {
	await canvas.decoration(() => {
		for (let line = 1; line <= count; line++) {
			const rule = { left, top: top + (height * line) / count, width, height: 0 };
			drawFrame(canvas, rule, FRAME_COLOUR, FRAME_LINE);
		}
	});
}
