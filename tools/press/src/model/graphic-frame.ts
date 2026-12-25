import { emuOf } from "./units.ts";
import { changeInside } from "./with-nodes.ts";
import { element, findChild, numberAttribute, withChildren, type XmlElement } from "./xml.ts";

const UNITS_IN_DEGREE = 60_000;
const FULL_TURN = 360 * UNITS_IN_DEGREE;

/** Where each element that draws an object holds the frame it is drawn in. Others, such as a chart, have none. */
const FRAMES: Readonly<Record<string, { readonly holder?: string; readonly frame: string }>> = {
	"wps:wsp": { holder: "wps:spPr", frame: "a:xfrm" },
	"pic:pic": { holder: "pic:spPr", frame: "a:xfrm" },
	"wpg:wgp": { holder: "wpg:grpSpPr", frame: "a:xfrm" },
	"wpg:grpSp": { holder: "wpg:grpSpPr", frame: "a:xfrm" },
	"wpg:graphicFrame": { frame: "wpg:xfrm" },
	"w14:contentPart": { frame: "w14:xfrm" },
};

/** How an object is turned and mirrored. */
export interface ObjectTurn {
	/** In degrees clockwise, from 0 up to 360. */
	readonly rotation: number;
	/** Whether it is mirrored left to right, and top to bottom. */
	readonly flipH: boolean;
	readonly flipV: boolean;
}

/** A place and a size in the units of files. */
export interface FileFrame {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

type FrameChange = (frame: XmlElement) => XmlElement;

/** The properties of an object that hold its frame first, which may leave it out. */
function changeHeldFrame(properties: XmlElement, change: FrameChange): XmlElement {
	const old = findChild(properties, "a:xfrm");
	const frame = old ?? element("a:xfrm", {}, [element("a:off", { x: 0, y: 0 })]);
	const others = properties.children.filter((child) => child !== old);
	return withChildren(properties, [change(frame), ...others]);
}

/** The element that draws an object, with the frame it is drawn in changed. */
export function changeFrame(graphic: XmlElement, change: FrameChange): XmlElement {
	const { holder, frame } = FRAMES[graphic.name] ?? {};
	return changeInside(graphic, (child) => {
		if (child.name === holder) return changeHeldFrame(child, change);
		return child.name === frame ? change(child) : child;
	});
}

/** The attributes of a frame that turn and mirror its object, those that do neither left out. */
export function turnAttributes({ rotation, flipH, flipV }: ObjectTurn) {
	const units = Math.round(rotation * UNITS_IN_DEGREE) % FULL_TURN;
	return {
		rot: units === 0 ? undefined : units,
		flipH: flipH ? 1 : undefined,
		flipV: flipV ? 1 : undefined,
	};
}

/** Where the frame of an object has it, in the units of the file. */
export function readPlace(frame: XmlElement | undefined): FileFrame {
	const [corner, size] = [findChild(frame, "a:off"), findChild(frame, "a:ext")];
	return {
		x: numberAttribute(corner, "x", 0),
		y: numberAttribute(corner, "y", 0),
		width: numberAttribute(size, "cx", 0),
		height: numberAttribute(size, "cy", 0),
	};
}

/** The units that a length of a file counts in a point, given what the length is on the page. */
export function unitsPerPoint(length: number, points: number): number {
	return length > 0 && points > 0 ? length / points : emuOf(1);
}

/** The a:off and a:ext of a frame. */
export function placeElements({ x, y, width, height }: FileFrame): XmlElement[] {
	return [
		element("a:off", { x: Math.round(x), y: Math.round(y) }),
		element("a:ext", { cx: Math.round(width), cy: Math.round(height) }),
	];
}

/** The element that draws an object, in another place and size, turned as `turn` has it. What a group holds is drawn larger or smaller with it. */
export function framedGraphic(graphic: XmlElement, place: FileFrame, turn: ObjectTurn): XmlElement {
	return changeFrame(graphic, (frame) => {
		const inner = frame.children.filter(
			(child) => typeof child !== "string" && ["a:chOff", "a:chExt"].includes(child.name),
		);
		const { rot: _, flipH: _h, flipV: _v, ...others } = frame.attributes;
		const attributes = { ...others, ...turnAttributes(turn) };
		return element(frame.name, attributes, [...placeElements(place), ...inner]);
	});
}
