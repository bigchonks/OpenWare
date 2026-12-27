import { type GuideReader, guideReader } from "./geometry-guides.ts";
import { type PathPoint, Pen } from "./outline-path.ts";
import { ellipseAngle, type OutlinePart, SHADES, turnBetween } from "./shape-outline.ts";
import { UNITS_PER_DEGREE } from "./turn-point.ts";
import { emuOf, pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

interface Size {
	readonly width: number;
	readonly height: number;
}

/** How bright the parts of a custom shape are, by what their paths write as their fill. */
const BRIGHTNESS: Readonly<Record<string, number>> = {
	darken: SHADES.darker,
	darkenLess: SHADES.dark,
	lighten: SHADES.lighter,
	lightenLess: SHADES.light,
};

/** What a part of a custom shape writes as its fill, or undefined for one that is filled as the shape is. */
export function fillMode({ isFilled, brightness }: OutlinePart): string | undefined {
	if (!isFilled) return "none";
	return Object.keys(BRIGHTNESS).find((mode) => BRIGHTNESS[mode] === brightness);
}

function pointsIn(step: XmlElement, read: GuideReader): PathPoint[] {
	return childrenNamed(step, "a:pt").map(({ attributes }) => [
		read(attributes.x),
		read(attributes.y),
	]);
}

/** The turn of an arc by an ellipse's own equation, for one seen from its centre from an angle on. */
function arcTurn(start: number, sweep: number, [across, down]: PathPoint): number {
	if (sweep === 0) return 0;
	const direction = Math.sign(sweep);
	if (Math.abs(sweep) >= 360) return 360 * direction;
	const [from, to] = [start, start + sweep].map((angle) => ellipseAngle(angle, across, down));
	const turn = turnBetween(from ?? 0, to ?? 0);
	return direction > 0 ? turn : turn - 360;
}

function drawArc(pen: Pen, { attributes }: XmlElement, read: GuideReader): void {
	const radii: PathPoint = [read(attributes.wR), read(attributes.hR)];
	const start = read(attributes.stAng) / UNITS_PER_DEGREE;
	const sweep = read(attributes.swAng) / UNITS_PER_DEGREE;
	// An arc that is not all numbers would have no end.
	if (![...radii, start, sweep].every(Number.isFinite)) return;
	pen.arc(...radii, ellipseAngle(start, ...radii), arcTurn(start, sweep, radii));
}

function drawStep(pen: Pen, step: XmlElement, read: GuideReader): void {
	const [first = [0, 0], second = first, third = second] = pointsIn(step, read);
	switch (step.name) {
		case "a:moveTo":
			pen.move(...first);
			break;
		case "a:lnTo":
			pen.line(first);
			break;
		case "a:cubicBezTo":
			pen.curve(first, second, third);
			break;
		case "a:quadBezTo":
			pen.bend(first, second);
			break;
		case "a:arcTo":
			drawArc(pen, step, read);
			break;
		case "a:close":
			pen.close();
			break;
	}
}

/** How many points a unit of a path is. One that gives no size of its own counts in EMU. */
function unitOf(path: XmlElement, side: "w" | "h", length: number): number {
	const units = numberAttribute(path, side, 0);
	return units > 0 ? length / units : pointsOf(1);
}

function readPart(path: XmlElement, size: Size, read: GuideReader): OutlinePart {
	const pen = new Pen(unitOf(path, "w", size.width), unitOf(path, "h", size.height));
	const steps = childElements(path);
	const start = steps.findIndex(({ name }) => name === "a:moveTo");
	for (const step of start === -1 ? [] : steps.slice(start)) drawStep(pen, step, read);
	const { fill = "norm" } = path.attributes;
	return {
		path: pen.path(),
		isFilled: fill !== "none",
		isStroked: booleanAttribute(path, "stroke") ?? true,
		brightness: BRIGHTNESS[fill] ?? 1,
	};
}

function readerFor(custom: XmlElement, { width, height }: Size): GuideReader {
	return guideReader(custom, emuOf(width), emuOf(height));
}

function isDrawable({ path }: OutlinePart): boolean {
	return path.every(({ points }) => points.flat().every(Number.isFinite));
}

/** The parts of an a:custGeom in a frame, back to front, from its top-left corner. Those that are damaged are left out. */
export function customOutline(custom: XmlElement, size: Size): OutlinePart[] {
	const read = readerFor(custom, size);
	return childrenNamed(findChild(custom, "a:pathLst"), "a:path")
		.map((path) => readPart(path, size, read))
		.filter(isDrawable);
}

/** The places in a frame where connectors join an a:custGeom, in its order. */
export function customSites(custom: XmlElement, size: Size): PathPoint[] {
	const read = readerFor(custom, size);
	return childrenNamed(findChild(custom, "a:cxnLst"), "a:cxn").map((site) => {
		const { x, y } = findChild(site, "a:pos")?.attributes ?? {};
		return [pointsOf(read(x)), pointsOf(read(y))];
	});
}
