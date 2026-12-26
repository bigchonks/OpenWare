import type { DrawnLine, LineArrow } from "./line.ts";

/** The widest a line can be, in points. */
export const WIDEST_LINE = 1584;

const ARROWS = {
	none: "none",
	arrow: "triangle",
	"open-arrow": "arrow",
	"stealth-arrow": "stealth",
	"diamond-arrow": "diamond",
	"oval-arrow": "oval",
} as const;

const SIZES = { small: "sm", medium: "med", large: "lg" } as const;

/** What each setting of a line can be, by the names commands take, with what the file holds for it. */
export const LINE_CHOICES = {
	compound: {
		single: "sng",
		double: "dbl",
		"thick-thin": "thickThin",
		"thin-thick": "thinThick",
		triple: "tri",
	},
	dash: {
		solid: "solid",
		"round-dot": "sysDot",
		"square-dot": "sysDash",
		dash: "dash",
		"dash-dot": "dashDot",
		"long-dash": "lgDash",
		"long-dash-dot": "lgDashDot",
		"long-dash-dot-dot": "lgDashDotDot",
	},
	cap: { square: "sq", round: "rnd", flat: "flat" },
	join: { round: "a:round", bevel: "a:bevel", miter: "a:miter" },
	sketch: {
		none: "lineSketchNone",
		curved: "lineSketchCurved",
		freehand: "lineSketchFreehand",
		scribble: "lineSketchScribble",
	},
	beginType: ARROWS,
	beginWidth: SIZES,
	beginLength: SIZES,
	endType: ARROWS,
	endWidth: SIZES,
	endLength: SIZES,
} as const;

type Choices = typeof LINE_CHOICES;

/** The settings of a line that are one of several choices. */
export type LineChoice = keyof Choices;

/** How a line is drawn, as the shape.line command and the Format Shape pane name it. Its width is in points. */
export type LineSettings = {
	readonly [Name in LineChoice]: keyof Choices[Name];
} & { readonly width: number };

/** Settings a person gave. Those left out keep their values. */
export type GivenLineSettings = Partial<LineSettings>;

/** The settings that a kind of dash gives a line: round dots take round ends too. */
export function dashSettings(dash: LineSettings["dash"]): GivenLineSettings {
	return dash === "round-dot" ? { dash, cap: "round" } : { dash };
}

/** The dashes that files made elsewhere hold and no choice names, as the choice that looks most like each. */
const OTHER_DASHES: Readonly<Record<string, keyof Choices["dash"]>> = {
	dot: "round-dot",
	sysDashDot: "dash-dot",
	sysDashDotDot: "long-dash-dot-dot",
};

/** The name of the choice that a file holds as `value`, or `usual` when none is. */
function nameOf<Name extends string>(
	choices: Readonly<Record<Name, string>>,
	value: string,
	usual: Name,
): Name {
	const names = Object.keys(choices) as Name[];
	return names.find((name) => choices[name] === value) ?? usual;
}

function arrowSettings({ type, width, length }: LineArrow) {
	return {
		type: nameOf(ARROWS, type, "none"),
		width: nameOf(SIZES, width, "medium"),
		length: nameOf(SIZES, length, "medium"),
	};
}

/** The settings that a line is drawn with. */
export function lineSettings(line: DrawnLine): LineSettings {
	const [begin, end] = [arrowSettings(line.startArrow), arrowSettings(line.endArrow)];
	return {
		width: line.width,
		compound: nameOf(LINE_CHOICES.compound, line.compound, "single"),
		dash: nameOf(LINE_CHOICES.dash, line.dash, OTHER_DASHES[line.dash] ?? "solid"),
		cap: nameOf(LINE_CHOICES.cap, line.cap, "flat"),
		join: nameOf(LINE_CHOICES.join, line.join, "miter"),
		sketch: nameOf(LINE_CHOICES.sketch, line.sketch, "none"),
		beginType: begin.type,
		beginWidth: begin.width,
		beginLength: begin.length,
		endType: end.type,
		endWidth: end.width,
		endLength: end.length,
	};
}
