import { UNITS_PER_DEGREE } from "./turn-point.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** The radians in a unit of the angles that files hold. */
const RADIANS = Math.PI / 180 / UNITS_PER_DEGREE;

type Operation = (a: number, b: number, c: number) => number;

/** What the formulas of guides do with their numbers, by the names that files write. */
const OPERATIONS: Readonly<Record<string, Operation>> = {
	val: (a) => a,
	"*/": (a, b, c) => (a * b) / c,
	"+-": (a, b, c) => a + b - c,
	"+/": (a, b, c) => (a + b) / c,
	"?:": (a, b, c) => (a > 0 ? b : c),
	abs: (a) => Math.abs(a),
	at2: (a, b) => Math.atan2(b, a) / RADIANS,
	cat2: (a, b, c) => a * Math.cos(Math.atan2(c, b)),
	cos: (a, b) => a * Math.cos(b * RADIANS),
	max: (a, b) => Math.max(a, b),
	min: (a, b) => Math.min(a, b),
	mod: (a, b, c) => Math.hypot(a, b, c),
	pin: (a, b, c) => Math.max(a, Math.min(b, c)),
	sat2: (a, b, c) => a * Math.sin(Math.atan2(c, b)),
	sin: (a, b) => a * Math.sin(b * RADIANS),
	sqrt: (a) => Math.sqrt(a),
	tan: (a, b) => a * Math.tan(b * RADIANS),
};

/** The parts of a side that have guides of their own, such as wd2 for half the width. */
const SHARES = [2, 3, 4, 5, 6, 8, 10, 12, 16, 32];

/** The guides that every shape has, for its width and height. */
function usualGuides(w: number, h: number): Map<string, number> {
	const [shorter, longer] = [Math.min(w, h), Math.max(w, h)];
	const shares = SHARES.flatMap((share): [string, number][] => [
		[`wd${share}`, w / share],
		[`hd${share}`, h / share],
		[`ssd${share}`, shorter / share],
	]);
	const turns = [2, 4, 8].map((share): [string, number] => [
		`cd${share}`,
		(360 * UNITS_PER_DEGREE) / share,
	]);
	return new Map([
		["l", 0],
		["t", 0],
		["r", w],
		["b", h],
		["w", w],
		["h", h],
		["hc", w / 2],
		["vc", h / 2],
		["ss", shorter],
		["ls", longer],
		["3cd4", 270 * UNITS_PER_DEGREE],
		["3cd8", 135 * UNITS_PER_DEGREE],
		["5cd8", 225 * UNITS_PER_DEGREE],
		["7cd8", 315 * UNITS_PER_DEGREE],
		...turns,
		...shares,
	]);
}

/** Reads a number that a geometry writes out or takes from a guide. It is no number where neither gives one. */
export type GuideReader = (written: string | undefined) => number;

/** What a guide's formula comes to, such as +- r 0 1. One that does not make sense gives no number. */
function resultOf(formula: string, read: GuideReader): number {
	const [name = "", ...values] = formula.trim().split(/\s+/);
	const [a = 0, b = 0, c = 0] = values.map(read);
	const operation = Object.hasOwn(OPERATIONS, name) ? OPERATIONS[name] : undefined;
	return operation?.(a, b, c) ?? Number.NaN;
}

/** Reads the numbers of an a:custGeom, whose guides count from its width and height in EMU. */
export function guideReader(custom: XmlElement, width: number, height: number): GuideReader {
	const guides = usualGuides(width, height);
	const read: GuideReader = (written = "") => {
		const number = written === "" ? Number.NaN : Number(written);
		return Number.isNaN(number) ? (guides.get(written) ?? Number.NaN) : number;
	};
	const formulas = ["a:avLst", "a:gdLst"].flatMap((list) => childElements(findChild(custom, list)));
	for (const { attributes } of formulas) {
		guides.set(attributes.name ?? "", resultOf(attributes.fmla ?? "", read));
	}
	return read;
}
