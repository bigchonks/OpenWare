import type { PressWrapping } from "@openware/tool-sdk/headless";
import { carryDrawings } from "./carry-drawings.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import type { Drawing } from "./drawing.ts";
import type { FloatOffsets } from "./float-position.ts";
import { type AxisPlace, axisPosition, drawingUnits } from "./floating-object.ts";
import { changedRun } from "./lifted-run.ts";
import { newObject } from "./new-object.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { sizedElement } from "./size-objects.ts";
import { changeInside } from "./with-nodes.ts";
import { wrapElement } from "./wrap-element.ts";
import { DISTANCES, isWrapElement, type WrapSettings } from "./wrap-settings.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** An object with the way that text goes round it next. */
export interface WrappedObject {
	readonly anchored: AnchoredDrawing;
	/** The object as large as it is on its page. */
	readonly drawing: Drawing;
	readonly wrapping: PressWrapping;
	readonly settings: Pick<WrapSettings, "sides" | "distances">;
	/** How far one that is in line stands from its column and its paragraph, where it floats next. */
	readonly offsets: FloatOffsets;
}

/** What a wp:inline holds, which a wp:anchor holds too. */
const IN_LINE = new Set([
	"wp:extent",
	"wp:effectExtent",
	"wp:docPr",
	"wp:cNvGraphicFramePr",
	"a:graphic",
]);

/** The attributes that only a wp:anchor has. */
const FLOATING = new Set([
	"simplePos",
	"relativeHeight",
	"behindDoc",
	"locked",
	"layoutInCell",
	"allowOverlap",
	"hidden",
]);

/** The attributes that tell how far text stays from an object. */
function distanceAttributes(distances: WrapSettings["distances"]): Record<string, string> {
	const sides = Object.keys(DISTANCES) as (keyof typeof DISTANCES)[];
	return Object.fromEntries(
		sides.map((side) => [DISTANCES[side], String(drawingUnits(distances[side]))]),
	);
}

/** The wp:anchor of an object with text going round it in another way. */
function rewrapped(anchor: XmlElement, object: WrappedObject): XmlElement {
	const { drawing, wrapping, settings } = object;
	const others = childElements(anchor).filter((child) => !isWrapElement(child));
	const at = others.findIndex(({ name }) => name === "wp:docPr");
	const wrap = wrapElement(drawing, { wrapping, sides: settings.sides });
	const children = others.toSpliced(at < 0 ? others.length : at, 0, wrap);
	const attributes = {
		...anchor.attributes,
		...distanceAttributes(settings.distances),
		behindDoc: wrapping === "behind" ? "1" : "0",
	};
	return { ...withChildren(anchor, children), attributes };
}

/** A wp:inline as the wp:anchor that keeps its object where it is, at a place among the floating ones. */
function floated(inline: XmlElement, { offsets }: WrappedObject, order: number): XmlElement {
	const settings = {
		...{ simplePos: 0, relativeHeight: order },
		...{ behindDoc: 0, locked: 0, layoutInCell: 1, allowOverlap: 1 },
	};
	return element("wp:anchor", { ...inline.attributes, ...settings }, [
		element("wp:simplePos", { x: 0, y: 0 }),
		axisPosition("H", { from: "column", offset: offsets.across }),
		axisPosition("V", { from: "paragraph", offset: offsets.down }),
		...childElements(inline),
	]);
}

/** A wp:anchor as the wp:inline of the same object. */
function settledInLine(anchor: XmlElement): XmlElement {
	const kept = Object.entries(anchor.attributes).filter(([name]) => !FLOATING.has(name));
	const distances = distanceAttributes({ top: 0, bottom: 0, left: 0, right: 0 });
	return element(
		"wp:inline",
		{ ...Object.fromEntries(kept), ...distances },
		childElements(anchor).filter(({ name }) => IN_LINE.has(name)),
	);
}

/** The w:drawing of a floating object as one in line, which keeps the size that it has on its page. */
function drawnInLine({ anchored, drawing }: WrappedObject): (own: XmlElement) => XmlElement {
	const size = { ...drawing, relativeWidth: undefined, relativeHeight: undefined };
	const sized = { drawing, story: anchored.paragraph.story, size };
	return (own) => changeInside(sizedElement(own, sized), settledInLine);
}

/** Puts floating objects in line, at the start of the paragraphs they are anchored to. */
function putInLine(document: OpenDocument, objects: readonly WrappedObject[]): OfficePackage {
	const inOrder = objects.toSorted((one, other) => one.anchored.offset - other.anchored.offset);
	const byParagraph = Map.groupBy(inOrder, ({ anchored }) => anchored.paragraph.element);
	const arriving = [...byParagraph.values()].flatMap((each) => {
		const block = each[0]?.anchored.paragraph;
		const runs = each.flatMap((object) => changedRun(object.anchored, drawnInLine(object)));
		return block === undefined ? [] : [{ block, offset: 0, runs }];
	});
	const leaving = objects.map(({ anchored }) => anchored);
	return changeParagraphs(document, carryDrawings(leaving, arriving));
}

/** Has text go round floating objects in another way, and has those in line float where they are, in front of the others. */
function putAfloat(document: OpenDocument, objects: readonly WrappedObject[]): OfficePackage {
	const inLine = objects.filter(({ drawing }) => drawing.wrapping === "in-line");
	const changes = objects.map((object) => {
		const { element: own, paragraph } = object.anchored;
		const place = inLine.indexOf(object);
		const { order } = newObject(document, "", place + 1);
		const change = (frame: XmlElement) =>
			rewrapped(place < 0 ? frame : floated(frame, object, order), object);
		return [
			{ element: own, story: paragraph.story },
			(drawing: XmlElement) => changeInside(drawing, change),
		] as const;
	});
	return changeParagraphs(document, new Map(changes));
}

/** Changes how text goes round objects. That is no change to the text, so none of it is tracked. */
export function wrapObjects(
	document: OpenDocument,
	objects: readonly WrappedObject[],
): OfficePackage {
	const settling = objects.filter(
		({ wrapping, drawing }) => wrapping === "in-line" && drawing.wrapping !== "in-line",
	);
	const floating = objects.filter(({ wrapping }) => wrapping !== "in-line");
	const pack = settling.length === 0 ? document.pack : putInLine(document, settling);
	return floating.length === 0 ? pack : putAfloat(document, floating);
}

/** A wp:anchor that measures how far down its object is from something else. A relative position stands in an alternative. */
function withVertical(anchor: XmlElement, place: AxisPlace): XmlElement {
	const isVertical = (child: XmlElement) =>
		child.name === "wp:positionV" ||
		(child.name === "mc:AlternateContent" &&
			findChild(child, "mc:Choice/wp:positionV") !== undefined);
	const children = childElements(anchor).map((child) =>
		isVertical(child) ? axisPosition("V", place) : child,
	);
	const attributes = { ...anchor.attributes, simplePos: "0" };
	return { ...withChildren(anchor, children), attributes };
}

/** Has floating objects measure how far down they are from something else. */
export function placeDown(
	document: OpenDocument,
	objects: readonly { readonly anchored: AnchoredDrawing; readonly place: AxisPlace }[],
): OfficePackage {
	const changes = objects.map(
		({ anchored, place }) =>
			[
				{ element: anchored.element, story: anchored.paragraph.story },
				(own: XmlElement) => changeInside(own, (anchor) => withVertical(anchor, place)),
			] as const,
	);
	return changeParagraphs(document, new Map(changes));
}
