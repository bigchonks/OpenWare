import { t } from "../text.ts";
import { ownAnchor } from "./anchor-on-page.ts";
import { carryDrawings } from "./carry-drawings.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { objectNamed } from "./delete-objects.ts";
import type { Drawing } from "./drawing.ts";
import { type DrawnObject, drawnObjects } from "./drawn-objects.ts";
import { offsetsAt } from "./float-position.ts";
import { drawingUnits, graphicHolding } from "./floating-object.ts";
import { type Bounds, boundsAround, frameBounds } from "./frame-bounds.ts";
import { framedGraphic, placeElements, readPlace, unitsPerPoint } from "./graphic-frame.ts";
import { graphicAlone, graphicInGroup, prefixesAround, withPrefixes } from "./grouped-graphic.ts";
import type { Layout, PlacedObject } from "./layout.ts";
import { newObject } from "./new-object.ts";
import { type AnchoredDrawing, type OpenDocument, openDocument } from "./open-document.ts";
import { withRoomInOrder } from "./order-objects.ts";
import type { OfficePackage } from "./package.ts";
import { frameOf, isInside, type SelectedObject, sizingPageOf } from "./selected-objects.ts";
import { type Successor, takeAnchor } from "./take-anchor.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The document's package once objects are grouped, and the name of the group. */
interface Grouped {
	readonly pack: OfficePackage;
	readonly name: string;
}

/** How far a corner on the page of an object is from what that object is measured from. */
function offsetsFor(layout: Layout, placed: PlacedObject, corner: Pick<Bounds, "left" | "top">) {
	const page = sizingPageOf(layout, placed.page);
	if (page === undefined) return { across: 0, down: 0 };
	return offsetsAt(placed.drawing, corner, { page, line: ownAnchor(layout, placed).line });
}

/** The element that draws an object in a group with a corner on its page. */
function memberGraphic({ drawing, left, top }: PlacedObject, bounds: Bounds): XmlElement[] {
	const graphic = graphicInGroup(drawing);
	if (graphic === undefined) return [];
	const place = {
		x: drawingUnits(left - bounds.left),
		y: drawingUnits(top - bounds.top),
		width: drawingUnits(drawing.width),
		height: drawingUnits(drawing.height),
	};
	return [framedGraphic(graphic, place, drawing)];
}

/** The wpg:wgp that holds objects of a page. */
function groupGraphic(members: readonly PlacedObject[], bounds: Bounds): XmlElement {
	const [width, height] = [drawingUnits(bounds.width), drawingUnits(bounds.height)];
	const frame = element("a:xfrm", {}, [
		...placeElements({ x: 0, y: 0, width, height }),
		element("a:chOff", { x: 0, y: 0 }),
		element("a:chExt", { cx: width, cy: height }),
	]);
	return element("wpg:wgp", {}, [
		element("wpg:cNvGrpSpPr"),
		element("wpg:grpSpPr", {}, [frame]),
		...members.flatMap((member) => memberGraphic(member, bounds)),
	]);
}

/**
 * Groups floating objects of one text, given from back to front, under a name where that is free.
 * The group takes the place of the last one. An object on another page comes to the page of that.
 */
export function groupObjects(
	layout: Layout,
	document: OpenDocument,
	members: readonly PlacedObject[],
	wanted?: string,
): Grouped | undefined {
	const front = members.at(-1);
	if (front === undefined) return undefined;
	const { id, name: next } = newObject(document, t("group.object"));
	const name = wanted !== undefined && objectNamed(document, wanted) === undefined ? wanted : next;
	const bounds = boundsAround(members.map((member) => frameBounds(frameOf(member))));
	const graphic = groupGraphic(members, bounds);
	const { paragraph, offset } = front.anchored;
	const runs = takeAnchor(front.drawing, {
		parts: {
			names: element("wp:docPr", { id, name }),
			graphic: graphicHolding(graphic),
			content: graphic.name,
		},
		drawing: { ...front.drawing, ...bounds, kind: "group", keepsRatio: false },
		offsets: offsetsFor(layout, front, bounds),
		order: front.drawing.order,
		prefixes: {},
	});
	const leaving = members.map(({ anchored }) => anchored);
	const changes = carryDrawings(leaving, [{ block: paragraph, offset, runs }]);
	return { pack: changeParagraphs(document, changes), name };
}

/** The objects right inside a group as they are drawn on its page, from back to front. */
function innerObjects(objects: readonly DrawnObject[], group: Drawing): DrawnObject[] {
	return objects.filter(({ around }) => around[0]?.drawing.element === group.element);
}

/** An object of an outermost group as it stands in the place of that. */
function successor(
	layout: Layout,
	placed: PlacedObject,
	{ drawing, frame }: DrawnObject,
	order: number,
): Successor {
	const size = { width: drawingUnits(frame.width), height: drawingUnits(frame.height) };
	const own = framedGraphic(drawing.element, { x: 0, y: 0, ...size }, frame);
	return {
		parts: graphicAlone(drawing, own),
		drawing,
		offsets: offsetsFor(layout, placed, frame),
		order,
		prefixes: prefixesAround(placed.drawing.element, drawing.element),
	};
}

/** Puts the objects of a group that is in no other in its place. `now` is the group as the document has it. */
function breakUp(
	layout: Layout,
	document: OpenDocument,
	placed: PlacedObject,
	now: AnchoredDrawing,
): OfficePackage {
	const { paragraph, offset } = now;
	const runs = innerObjects(drawnObjects(placed), placed.drawing).flatMap((object, at) =>
		takeAnchor(now.drawing, successor(layout, placed, object, now.drawing.order + at)),
	);
	return changeParagraphs(document, carryDrawings([now], [{ block: paragraph, offset, runs }]));
}

/** Puts the objects of a group inside another one in its place there. */
function breakUpInside(
	document: OpenDocument,
	{ paragraph }: AnchoredDrawing,
	group: Drawing,
): OfficePackage {
	const flat = { left: group.left, top: group.top, drawing: group };
	const own = readPlace(findChild(group.element, "wpg:grpSpPr/a:xfrm"));
	const across = unitsPerPoint(own.width, group.width);
	const down = unitsPerPoint(own.height, group.height);
	const members = innerObjects(drawnObjects(flat), group).map(({ drawing, frame }) => {
		const place = {
			x: own.x + (frame.left - group.left) * across,
			y: own.y + (frame.top - group.top) * down,
			width: frame.width * across,
			height: frame.height * down,
		};
		const graphic = withPrefixes(drawing.element, prefixesAround(group.element, drawing.element));
		return framedGraphic(graphic, place, frame);
	});
	const change = [{ element: group.element, story: paragraph.story }, () => members] as const;
	return changeParagraphs(document, new Map([change]));
}

/** Breaks one group up, once the objects in front of it have made room for its own in the drawing order. */
function ungroupOne(layout: Layout, pack: OfficePackage, object: SelectedObject): OfficePackage {
	const { placed, drawing } = object;
	const before = openDocument(pack);
	const found = objectNamed(before, drawing.name);
	if (found === undefined) return pack;
	if (isInside(object)) return breakUpInside(before, found.anchored, found.drawing);
	const roomy = openDocument(withRoomInOrder(before, found.anchored, drawing.children.length));
	const now = objectNamed(roomy, drawing.name);
	return now === undefined ? pack : breakUp(layout, roomy, placed, now.anchored);
}

/** Breaks groups up into their objects, which stay where they are and take the anchor and the wrapping of their group. */
export function ungroupObjects(
	layout: Layout,
	{ pack }: OpenDocument,
	groups: readonly SelectedObject[],
): OfficePackage {
	return groups.reduce((changed, group) => ungroupOne(layout, changed, group), pack);
}
