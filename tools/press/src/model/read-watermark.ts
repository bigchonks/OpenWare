import type { PressWatermark } from "@openware/tool-sdk/headless";
import { vmlColour, vmlDegrees, vmlLength, vmlShare, vmlStyle } from "./vml.ts";
import { watermarkRuns } from "./watermarks.ts";
import { childElements, childrenNamed, findChild, type XmlElement } from "./xml.ts";

/** The words of a watermark and how they look. */
export type WatermarkText = Extract<PressWatermark, { kind: "text" }>;

/** The picture of a watermark as its header shows it. */
interface WatermarkPicture {
	readonly kind: "picture";
	/** The id of the header's relationship to it. */
	readonly relation: string;
	/** The name of the file it was chosen from, or "" where the header does not tell. */
	readonly title: string;
	readonly washout: boolean;
}

/** A watermark as a header holds it: what it shows, and how large in points and how far turned in degrees. */
export interface WatermarkShape {
	readonly look: WatermarkText | WatermarkPicture;
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
}

/** The longest side a watermark may have, in points. */
export const LONGEST_SIDE = 100_000;

/** The most characters a watermark may have. */
export const MOST_CHARACTERS = 255;

/** The font size that stands for one that fits the words between the margins. */
export const AUTO_SIZE = 1;

const USUAL_FONT = "Carlito";
const USUAL_COLOUR = "#C0C0C0";

/** How many degrees a horizontal watermark may be turned. */
const NEARLY_LEVEL = 1;

function readText(shape: XmlElement, path: XmlElement, rotation: number): WatermarkText {
	const style = vmlStyle(path);
	const size = vmlLength(style.get("font-size")) ?? AUTO_SIZE;
	const isLevel = Math.min(rotation, 360 - rotation) < NEARLY_LEVEL;
	return {
		kind: "text",
		text: (path.attributes.string ?? "").slice(0, MOST_CHARACTERS),
		font: (style.get("font-family") ?? "").replace(/["']/g, "") || USUAL_FONT,
		size: size > AUTO_SIZE ? size : "Auto",
		colour: vmlColour(shape.attributes.fillcolor, USUAL_COLOUR),
		semitransparent: vmlShare(findChild(shape, "v:fill")?.attributes.opacity, 1) < 1,
		layout: isLevel ? "Horizontal" : "Diagonal",
	};
}

function readPicture({ attributes }: XmlElement): WatermarkPicture {
	return {
		kind: "picture",
		relation: attributes["r:id"] ?? "",
		title: attributes["o:title"] ?? "",
		washout: vmlShare(attributes.gain, 1) < 1,
	};
}

function readLook(shape: XmlElement, rotation: number): WatermarkShape["look"] | undefined {
	const path = findChild(shape, "v:textpath");
	if (path !== undefined) return readText(shape, path, rotation);
	const image = findChild(shape, "v:imagedata");
	return image === undefined ? undefined : readPicture(image);
}

/** A side that a watermark can be drawn with. */
function isSide(length: number | undefined): length is number {
	return length !== undefined && length > 0 && length <= LONGEST_SIDE;
}

/** What a VML shape shows, or undefined for one that shows neither words nor a picture. */
function readShape(shape: XmlElement): WatermarkShape | undefined {
	const style = vmlStyle(shape);
	const rotation = vmlDegrees(style.get("rotation"));
	const [width, height] = [vmlLength(style.get("width")), vmlLength(style.get("height"))];
	const look = readLook(shape, rotation);
	if (look === undefined || !isSide(width) || !isSide(height)) return undefined;
	return { look, width, height, rotation };
}

const known = new WeakMap<XmlElement, WatermarkShape | null>();

/** The watermark that a header holds in VML, as Word writes them, or null for none. */
export function readWatermark(root: XmlElement): WatermarkShape | null {
	const before = known.get(root);
	if (before !== undefined) return before;
	const drawn = watermarkRuns(root).flatMap((run) => childrenNamed(run, "w:pict"));
	const [shape = null] = drawn.flatMap(childElements).flatMap((each) => readShape(each) ?? []);
	known.set(root, shape);
	return shape;
}
