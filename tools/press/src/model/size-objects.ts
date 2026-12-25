import { withFrameLock, withGraphicLock } from "./aspect-lock.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import type { Drawing } from "./drawing.ts";
import { drawingUnits } from "./floating-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { type RelativeSize, withRelativeSizes } from "./relative-size.ts";
import type { Story } from "./stories.ts";
import { withIgnorable } from "./with-ignorable.ts";
import { withNodes } from "./with-nodes.ts";
import { element, findChild, numberAttribute, withChildren, type XmlElement } from "./xml.ts";

const WORD_DRAWING_2010 = "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing";

const UNITS_IN_DEGREE = 60_000;

/** How large an object becomes, and how it is turned. */
export interface ObjectSize {
	/** Its size in points. */
	readonly width: number;
	readonly height: number;
	/** What its width and height follow on the page, or undefined for sides that keep their length. */
	readonly relativeWidth: RelativeSize | undefined;
	readonly relativeHeight: RelativeSize | undefined;
	/** In degrees clockwise, from 0 up to 360. */
	readonly rotation: number;
	readonly keepsRatio: boolean;
}

/** An object as it is on its page now, the text it is in, and the size it gets. */
export interface SizedObject {
	readonly drawing: Drawing;
	readonly story: Pick<Story, "part">;
	readonly size: ObjectSize;
}

/** Where each element that draws an object holds the frame it is drawn in. Others, such as a chart, have none. */
const FRAMES: Readonly<Record<string, { readonly holder?: string; readonly frame: string }>> = {
	"wps:wsp": { holder: "wps:spPr", frame: "a:xfrm" },
	"pic:pic": { holder: "pic:spPr", frame: "a:xfrm" },
	"wpg:wgp": { holder: "wpg:grpSpPr", frame: "a:xfrm" },
	"wpg:grpSp": { holder: "wpg:grpSpPr", frame: "a:xfrm" },
	"wpg:graphicFrame": { frame: "wpg:xfrm" },
	"w14:contentPart": { frame: "w14:xfrm" },
};

/** What stands between a drawing's frame and the element that draws its object. */
const AROUND = new Set(["a:graphic", "a:graphicData", "mc:AlternateContent", "mc:Choice"]);

/** An element with the elements directly inside it changed. */
function changeInside(parent: XmlElement, change: (child: XmlElement) => XmlElement): XmlElement {
	return withNodes(
		parent,
		parent.children.map((child) => (typeof child === "string" ? child : change(child))),
	);
}

/** The size that a frame gets, in the units of the group it is in. */
function extentOf(old: XmlElement | undefined, { drawing, size }: SizedObject): XmlElement {
	const isInGroup = drawing.element.name !== "w:drawing";
	const side = (name: "cx" | "cy", before: number, points: number) => {
		if (!isInGroup || before === 0) return drawingUnits(points);
		return Math.round((numberAttribute(old, name, 0) * points) / before);
	};
	return element("a:ext", {
		cx: side("cx", drawing.width, size.width),
		cy: side("cy", drawing.height, size.height),
	});
}

/** The frame that an object is drawn in, with another size and rotation. */
function sizedFrame(frame: XmlElement, sized: SizedObject): XmlElement {
	const rotation = Math.round(sized.size.rotation * UNITS_IN_DEGREE);
	const old = findChild(frame, "a:ext");
	const extent = extentOf(old, sized);
	const { rot: _, ...others } = frame.attributes;
	const children =
		old === undefined
			? [...frame.children, extent]
			: frame.children.map((child) => (child === old ? extent : child));
	return element(frame.name, rotation === 0 ? others : { ...others, rot: rotation }, children);
}

/** The properties of an object that hold its frame first, which may leave it out. */
function sizedProperties(properties: XmlElement, sized: SizedObject): XmlElement {
	const old = findChild(properties, "a:xfrm");
	const frame = old ?? element("a:xfrm", {}, [element("a:off", { x: 0, y: 0 })]);
	const others = properties.children.filter((child) => child !== old);
	return withChildren(properties, [sizedFrame(frame, sized), ...others]);
}

/** The element that draws an object, with its size, rotation and lock. */
function sizedGraphic(graphic: XmlElement, sized: SizedObject): XmlElement {
	const { holder, frame } = FRAMES[graphic.name] ?? {};
	const framed = changeInside(graphic, (child) => {
		if (child.name === holder) return sizedProperties(child, sized);
		return child.name === frame ? sizedFrame(child, sized) : child;
	});
	return withGraphicLock(framed, sized.size.keepsRatio);
}

/** What stands around the element that draws an object, with that sized. */
function sizedInside(parent: XmlElement, sized: SizedObject): XmlElement {
	return changeInside(parent, (child) => {
		if (AROUND.has(child.name)) return sizedInside(child, sized);
		return parent.name === "a:graphicData" || parent.name === "mc:Choice"
			? sizedGraphic(child, sized)
			: child;
	});
}

/** The wp:inline or wp:anchor of an object, with its size and rotation. */
function sizedPlace(place: XmlElement, sized: SizedObject): XmlElement {
	const { width, height, relativeWidth, relativeHeight, keepsRatio } = sized.size;
	const extent = { cx: drawingUnits(width), cy: drawingUnits(height) };
	const inside = changeInside(sizedInside(place, sized), (child) =>
		child.name === "wp:extent" ? element("wp:extent", extent) : child,
	);
	const locked = withFrameLock(inside, keepsRatio);
	if (place.name === "wp:inline") return locked;
	return withRelativeSizes(locked, { H: relativeWidth, V: relativeHeight });
}

function sizedElement(own: XmlElement, sized: SizedObject): XmlElement {
	if (own.name !== "w:drawing") return sizedGraphic(own, sized);
	return changeInside(own, (place) => sizedPlace(place, sized));
}

/** The parts with objects that follow their pages, whose sizes have names of a later version. */
function partsWithRelativeSizes(objects: readonly SizedObject[]): Set<string> {
	const following = objects.filter(
		({ size }) => size.relativeWidth !== undefined || size.relativeHeight !== undefined,
	);
	return new Set(following.map(({ story }) => story.part));
}

/** The document's package with some of its objects sized and turned. */
export function sizeObjects(
	document: Pick<OpenDocument, "pack">,
	objects: readonly SizedObject[],
): OfficePackage {
	const changes = objects.map(
		(sized) =>
			[
				{ element: sized.drawing.element, story: sized.story },
				(own: XmlElement) => sizedElement(own, sized),
			] as const,
	);
	const pack = changeParagraphs(document, new Map(changes));
	return [...partsWithRelativeSizes(objects)].reduce((changed, part) => {
		const root = withIgnorable(readPart(changed, part), "wp14", WORD_DRAWING_2010);
		return withPart(changed, part, root);
	}, pack);
}
