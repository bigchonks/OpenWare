import { turnedPoint } from "../shared/turned-point.ts";
import { ownAnchor } from "./anchor-on-page.ts";
import { changeParagraphs, changeWithin, type ParagraphChange } from "./change-paragraphs.ts";
import { type Drawing, graphicTrail } from "./drawing.ts";
import { type FloatOffsets, offsetsAt } from "./float-position.ts";
import { drawingUnits } from "./floating-object.ts";
import { type Bounds, boundsAround, frameBounds } from "./frame-bounds.ts";
import {
	changeFrame,
	type FileFrame,
	placeElements,
	readPlace,
	unitsPerPoint,
} from "./graphic-frame.ts";
import type { Layout, PlacedObject } from "./layout.ts";
import { type AnchoredDrawing, type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { withAxis } from "./place-objects.ts";
import { withRelativeSizes } from "./relative-size.ts";
import { sizingPageOf } from "./selected-objects.ts";
import { sizedOnPage } from "./sized-on-page.ts";
import { changeInside } from "./with-nodes.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** How far apart two lengths may be and still be the same one, in points. */
const SAME_LENGTH = 0.005;

type Changes = ReadonlyMap<XmlElement, ParagraphChange>;

/** A group with the frame that encloses what it holds, and the changes that give that to it and to the groups in it. */
interface Fitted {
	readonly bounds: Bounds;
	readonly changes: Changes;
}

function isSame(one: number, other: number): boolean {
	return Math.abs(one - other) < SAME_LENGTH;
}

function isSameBounds(one: Bounds, other: Bounds): boolean {
	return (["left", "top", "width", "height"] as const).every((key) => isSame(one[key], other[key]));
}

/** The frame of a group once it encloses `inner`, which stays where it is although the group turns and mirrors it about another middle. */
function frameAround(group: Drawing, inner: Bounds): Bounds {
	const middle = { x: group.left + group.width / 2, y: group.top + group.height / 2 };
	const away = {
		x: inner.left + inner.width / 2 - middle.x,
		y: inner.top + inner.height / 2 - middle.y,
	};
	const mirrored = { x: group.flipH ? -away.x : away.x, y: group.flipV ? -away.y : away.y };
	const moved = turnedPoint(mirrored, group.rotation);
	return {
		left: middle.x + moved.x - inner.width / 2,
		top: middle.y + moved.y - inner.height / 2,
		width: inner.width,
		height: inner.height,
	};
}

/** The place in what a group holds that it shows: its a:chOff and a:chExt, or its own size where it has none. */
function readInner(frame: XmlElement): FileFrame {
	const [corner, size] = [findChild(frame, "a:chOff"), findChild(frame, "a:chExt")];
	const own = findChild(frame, "a:ext");
	return {
		x: numberAttribute(corner, "x", 0),
		y: numberAttribute(corner, "y", 0),
		width: numberAttribute(size, "cx", numberAttribute(own, "cx", 0)),
		height: numberAttribute(size, "cy", numberAttribute(own, "cy", 0)),
	};
}

/** The a:chOff and a:chExt of a group that shows no more than `bounds` of what it holds. */
function innerElements(frame: XmlElement, group: Drawing, bounds: Bounds): XmlElement[] {
	const { x, y, width, height } = readInner(frame);
	const [across, down] = [unitsPerPoint(width, group.width), unitsPerPoint(height, group.height)];
	const corner = {
		x: Math.round(x + (bounds.left - group.left) * across),
		y: Math.round(y + (bounds.top - group.top) * down),
	};
	const size = { cx: Math.round(bounds.width * across), cy: Math.round(bounds.height * down) };
	return [element("a:chOff", corner), element("a:chExt", size)];
}

/** The change that has a group show `inner`, in the frame `outer` of the group around it, if any. */
function fitting(group: Drawing, inner: Bounds, outer: Bounds): ParagraphChange {
	return (own) =>
		changeFrame(own, (frame) => {
			const { x, y, width, height } = readPlace(frame);
			const [across, down] = [
				unitsPerPoint(width, group.width),
				unitsPerPoint(height, group.height),
			];
			// The outermost group stands where its anchor has it.
			const isMoved = own.name !== "wpg:wgp";
			const place = {
				x: isMoved ? x + (outer.left - group.left) * across : x,
				y: isMoved ? y + (outer.top - group.top) * down : y,
				width: outer.width * across,
				height: outer.height * down,
			};
			const children = [...placeElements(place), ...innerElements(frame, group, inner)];
			return element(frame.name, frame.attributes, children);
		});
}

/** What a group is once it encloses what it holds, the groups in it first. One that holds nothing stays as it is. */
function fitted(group: Drawing): Fitted & { readonly inner: Bounds } {
	const inside = group.children.map((child) => {
		if (child.kind !== "group") return { frame: child, changes: new Map() };
		const { bounds, changes } = fitted(child);
		return { frame: { ...bounds, rotation: child.rotation }, changes };
	});
	if (inside.length === 0) return { bounds: group, inner: group, changes: new Map() };
	const inner = boundsAround(inside.map(({ frame }) => frameBounds(frame)));
	const bounds = frameAround(group, inner);
	const own = [group.element, fitting(group, inner, bounds)] as const;
	const changes = new Map([...inside.flatMap((each) => [...each.changes]), own]);
	return { bounds, inner, changes };
}

/** How far from its anchor a group is once its corner has moved by `bounds`. */
function newOffsets(layout: Layout, placed: PlacedObject, bounds: Bounds): FloatOffsets {
	const { page, left, top, drawing } = placed;
	const sizing = sizingPageOf(layout, page);
	if (sizing === undefined) return { across: 0, down: 0 };
	const corner = { left: left + bounds.left, top: top + bounds.top };
	return offsetsAt(drawing, corner, { page: sizing, line: ownAnchor(layout, placed).line });
}

/** Where a group goes along each axis, left out for one along which its frame stays as it is: that keeps what it is lined up with. */
function newPlaces(layout: Layout, placed: PlacedObject, bounds: Bounds) {
	const { horizontal, vertical, width, height } = placed.drawing;
	const { across, down } = newOffsets(layout, placed, bounds);
	const staysAcross = isSame(bounds.left, 0) && isSame(bounds.width, width);
	const staysDown = isSame(bounds.top, 0) && isSame(bounds.height, height);
	return {
		across: staysAcross ? undefined : { from: horizontal.from, offset: across },
		down: staysDown ? undefined : { from: vertical.from, offset: down },
	};
}

/** The change that gives the wp:inline or wp:anchor of a group the size and the place of its new frame. */
function fittedAnchor(layout: Layout, placed: PlacedObject, bounds: Bounds): ParagraphChange {
	const extent = { cx: drawingUnits(bounds.width), cy: drawingUnits(bounds.height) };
	return (own) => {
		const sized = changeInside(own, (child) =>
			child.name === "wp:extent" ? element("wp:extent", extent) : child,
		);
		if (own.name === "wp:inline") return sized;
		const { across, down } = newPlaces(layout, placed, bounds);
		const moved = withAxis(withAxis(sized, "H", across), "V", down);
		return withRelativeSizes(moved, { H: undefined, V: undefined });
	};
}

/** The change that has an outermost group enclose what it holds, or undefined where it does so already. */
function groupChange(
	layout: Layout,
	placed: PlacedObject,
	now: AnchoredDrawing,
): ParagraphChange | undefined {
	const page = sizingPageOf(layout, placed.page);
	const graphic = graphicTrail(now.element).at(-1);
	if (page === undefined || graphic === undefined) return undefined;
	const group = { ...sizedOnPage(now.drawing, page), element: graphic };
	const { bounds, inner, changes } = fitted(group);
	if (isSameBounds(inner, group)) return undefined;
	const place = fittedAnchor(layout, placed, bounds);
	return (own) => changeInside(changeWithin(own, changes), place);
}

function changesFor(
	layout: Layout,
	{ drawings }: OpenDocument,
	groups: readonly PlacedObject[],
): (readonly [AnchoredDrawing, ParagraphChange])[] {
	return [...new Set(groups)].flatMap((placed) => {
		const now = drawings.find(({ drawing }) => drawing.name === placed.drawing.name);
		const change = now && groupChange(layout, placed, now);
		return now === undefined || change === undefined ? [] : [[now, change] as const];
	});
}

/** A package whose groups enclose what they hold after a change to it. What they hold stays where it is. `layout` has the groups where they were before. */
export function fitGroups(
	layout: Layout,
	pack: OfficePackage,
	groups: readonly PlacedObject[],
): OfficePackage {
	if (groups.length === 0) return pack;
	const changes = changesFor(layout, openDocument(pack), groups).map(
		([{ element: own, paragraph }, change]) =>
			[{ element: own, story: paragraph.story }, change] as const,
	);
	return changeParagraphs({ pack }, new Map(changes));
}
