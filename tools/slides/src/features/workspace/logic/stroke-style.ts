import { dashArray } from "../../../shared/dash-array.ts";

/** How a line is drawn, as a:ln names it. Its width is in points. */
interface Line {
	readonly width: number;
	readonly dash: string;
	readonly cap: string;
	readonly join: string;
}

const CAPS: Readonly<Record<string, "round" | "square">> = { rnd: "round", sq: "square" };
const JOINS: Readonly<Record<string, "round" | "bevel">> = {
	"a:round": "round",
	"a:bevel": "bevel",
};

/** How many times as long as the line is wide a mitred corner is at most. */
const MITRE_LIMIT = 8;

/** The style that strokes an SVG path as a line, whatever its colour. */
export function strokeStyle(line: Line) {
	return {
		"stroke-width": `${line.width}px`,
		"stroke-dasharray": dashArray(line),
		"stroke-linecap": CAPS[line.cap] ?? ("butt" as const),
		"stroke-linejoin": JOINS[line.join] ?? ("miter" as const),
		"stroke-miterlimit": MITRE_LIMIT,
	};
}
