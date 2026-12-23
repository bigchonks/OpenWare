import { expect } from "vitest";
import type { OoxmlPackage, Relationship } from "./package.ts";
import { expectNear } from "./session.ts";
import { descendants, find, findAll, type XmlElement } from "./xml.ts";

// SmartArt graphics: how the shapes a state gives stand to each other, and what a saved graphic's
// data, layout, style, colours and drawing parts hold.

/** A shape a SmartArt graphic draws, as the editors' states give it. Lengths are points. */
export interface DiagramShape {
	/** The Text Pane line it shows, from 1, or null for a shape of the layout's own, such as an arrow. */
	readonly line: number | null;
	/** Its preset geometry as a:prstGeom names it, such as rect or rightArrow. */
	readonly geometry: string;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Degrees clockwise. */
	readonly rotation: number;
	readonly flipH: boolean;
}

interface Diagram<Shape extends DiagramShape> {
	readonly shapes: readonly Shape[];
}

/** The shapes that show Text Pane lines, in line order. */
export function lineShapes<Shape extends DiagramShape>(diagram: Diagram<Shape>): Shape[] {
	return diagram.shapes
		.filter((shape) => shape.line !== null)
		.sort((one, other) => (one.line ?? 0) - (other.line ?? 0));
}

/** The shapes that show no line, such as the arrows between shapes. */
export function arrowShapes<Shape extends DiagramShape>(diagram: Diagram<Shape>): Shape[] {
	return diagram.shapes.filter((shape) => shape.line === null);
}

const centre = (shape: DiagramShape) => shape.left + shape.width / 2;

const ARROWS: readonly (readonly [string, number])[] = [
	["rightarrow", 0],
	["downarrow", 90],
	["leftarrow", 180],
	["uparrow", 270],
];

/** The direction an arrow shape points in, degrees clockwise from pointing right, through its flip and rotation; null for a shape that is no arrow. */
function pointing(shape: DiagramShape): number | null {
	const found = ARROWS.find(([name]) => shape.geometry.toLowerCase().endsWith(name));
	if (found === undefined) return null;
	const [, base] = found;
	const flipped = shape.flipH ? 180 - base : base;
	return (((flipped + shape.rotation) % 360) + 360) % 360;
}

/** Expects the shapes that show lines in a row from left to right (or right to left), each joined to the next by an arrow pointing that way, within a degree. */
export function expectArrows(diagram: Diagram<DiagramShape>, towards: "right" | "left"): void {
	const sign = towards === "right" ? 1 : -1;
	const places = lineShapes(diagram).map((shape) => sign * centre(shape));
	const arrows = arrowShapes(diagram).sort((one, other) => sign * (centre(one) - centre(other)));
	expect(arrows, "the arrows joining the shapes").toHaveLength(places.length - 1);
	arrows.forEach((arrow, index) => {
		expect(sign * centre(arrow), `arrow ${index + 1}`).toBeGreaterThan(places[index] ?? 0);
		expect(sign * centre(arrow), `arrow ${index + 1}`).toBeLessThan(places[index + 1] ?? 0);
		const angle = pointing(arrow) ?? Number.NaN;
		const off = Math.abs(((((angle - (towards === "right" ? 0 : 180)) % 360) + 540) % 360) - 180);
		expect(off, `arrow ${index + 1} points ${towards}`).toBeLessThanOrEqual(1);
	});
}

/** Expects each shape at the place of the one expected, within 0.1 pt, line shapes by line and the others left to right. */
export function expectPlaces(
	actual: readonly DiagramShape[],
	expected: readonly DiagramShape[],
): void {
	const order = (shapes: readonly DiagramShape[]) =>
		[...shapes].sort(
			(one, other) => (one.line ?? 1000) - (other.line ?? 1000) || one.left - other.left,
		);
	const [found, wanted] = [order(actual), order(expected)];
	expect(found).toHaveLength(wanted.length);
	wanted.forEach((shape, index) => {
		for (const side of ["left", "top", "width", "height"] as const) {
			expectNear(found[index]?.[side], shape[side], 0.1, side);
		}
	});
}

/** The uniqueId of a diagram's layout, quick style or colours part. */
export function uniqueId(pack: OoxmlPackage, part: Relationship | undefined): string | undefined {
	return part === undefined ? undefined : pack.xml(part.target).attributes.uniqueId;
}

/** The text of a data part's nodes (dgm:pt of type node) that hold any. */
export function nodeTexts(data: XmlElement): string[] {
	return findAll(find(data, "dgm:ptLst"), "dgm:pt")
		.filter((point) => (point.attributes.type ?? "node") === "node")
		.map((point) =>
			descendants(find(point, "dgm:t"), "a:t")
				.map((text) => text.text)
				.join(""),
		)
		.filter((text) => text !== "");
}

/** Every element below `element` whose name, without its prefix, is `local`, as a drawing part's dsp:sp. */
function local(element: XmlElement, name: string): XmlElement[] {
	return element.children.flatMap((child) => [
		...(child.name.slice(child.name.indexOf(":") + 1) === name ? [child] : []),
		...local(child, name),
	]);
}

/** The text of a drawing part's shapes that hold any. */
export function drawnTexts(drawing: XmlElement): string[] {
	return local(drawing, "sp")
		.map((shape) =>
			descendants(shape, "a:t")
				.map((text) => text.text)
				.join(""),
		)
		.filter((text) => text !== "");
}
