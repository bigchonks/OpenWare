import type { EffectPart } from "./effect-parts.ts";

/** The groups that the dialogs list effects in. */
export const EFFECT_GROUPS = ["Basic", "Subtle", "Moderate", "Exciting"] as const;

export type EffectGroup = (typeof EFFECT_GROUPS)[number];

/** An option of an effect that brings an object in, and of the one that takes it away. */
interface RevealOption {
	readonly entrance: string;
	readonly exit: string;
	/** The number of the variant that the option adds, for each of the two. */
	readonly subtype: number;
	readonly exitSubtype: number;
	/** The number of the preset, for an option that is a preset of its own. */
	readonly presetId?: number;
}

/** An effect that brings an object in, and backwards takes it away. */
export interface RevealEffect {
	readonly presetId: number;
	readonly entrance: string;
	readonly exit: string;
	/** Where the dialogs list it, or null for one that they list by its options. */
	readonly group: EffectGroup | null;
	/** Its options, one of each list chosen, the first at first. */
	readonly options: readonly (readonly RevealOption[])[];
	/** What it does as it brings an object in with some of its options, by their names there. */
	parts(chosen: ReadonlySet<string>): readonly EffectPart[];
}

const X = "#ppt_x";
const Y = "#ppt_y";
const WIDTH = "#ppt_w";
const HEIGHT = "#ppt_h";
/** Where an object is just out of the slide, by the side it is at. */
const OUTSIDE = {
	Left: "0-#ppt_w/2",
	Right: "1+#ppt_w/2",
	Top: "0-#ppt_h/2",
	Bottom: "1+#ppt_h/2",
} as const;

type Side = keyof typeof OUTSIDE;

/** A value that goes evenly through `values`. */
function through(attribute: string, values: readonly string[], time: number): EffectPart {
	const step = 100 / (values.length - 1);
	return {
		kind: "value",
		attribute,
		time,
		keys: values.map((value, index) => [index * step, value] as const),
	};
}

/** A value that follows a formula as `$` goes from 0 to 1. */
function along(attribute: string, formula: string, time: number): EffectPart {
	const keys = [
		[0, "0"],
		[100, "1"],
	] as const;
	return { kind: "value", attribute, time, keys, formula };
}

function filter(name: string, time: number): EffectPart {
	return { kind: "filter", filter: name, time };
}

/** Lets an object grow from nothing, or from a share of its size. */
function growing(time: number, share = "0"): EffectPart[] {
	const start = (size: string) => (share === "0" ? share : `${size}*${share}`);
	return [
		through("ppt_w", [start(WIDTH), WIDTH], time),
		through("ppt_h", [start(HEIGHT), HEIGHT], time),
	];
}

const turning = (degrees: number, time: number): EffectPart =>
	through("style.rotation", [String(degrees), "0"], time);

/** An option of the same name and number both ways. */
function both(name: string, subtype: number, presetId?: number): RevealOption {
	const option = { entrance: name, exit: name, subtype, exitSubtype: subtype };
	return presetId === undefined ? option : { ...option, presetId };
}

/** The sides that an object comes from, and goes to, with the numbers of the variants. */
const SIDES: Readonly<Record<string, number>> = { Bottom: 4, Left: 8, Right: 2, Top: 1 };
const CORNERS: Readonly<Record<string, number>> = {
	"Bottom-Left": 12,
	"Bottom-Right": 6,
	"Top-Left": 9,
	"Top-Right": 3,
};

function sideOptions(sides: Readonly<Record<string, number>>, away: string): RevealOption[] {
	return Object.entries(sides).map(([side, subtype]) => ({
		entrance: `From ${side}`,
		exit: `${away} ${side}`,
		subtype,
		exitSubtype: subtype,
	}));
}

/** The sides among those that an option such as From Bottom-Left names. */
function sidesIn(chosen: ReadonlySet<string>): Side[] {
	const names = [...chosen].flatMap((name) => name.replace("From ", "").split("-"));
	return names.filter((name): name is Side => name in OUTSIDE);
}

/** The place across and down that an object starts at when it comes from out of the slide. */
function fromOutside(chosen: ReadonlySet<string>, time: number): EffectPart[] {
	const sides = sidesIn(chosen);
	const across = sides.find((side) => side === "Left" || side === "Right");
	const down = sides.find((side) => side === "Top" || side === "Bottom");
	return [
		through("ppt_x", [across === undefined ? X : OUTSIDE[across], X], time),
		through("ppt_y", [down === undefined ? Y : OUTSIDE[down], Y], time),
	];
}

const IN_OUT = [
	{ entrance: "In", exit: "In", subtype: 16, exitSubtype: 16 },
	{ entrance: "Out", exit: "Out", subtype: 32, exitSubtype: 32 },
];
const SHAPES = [
	both("Circle", 0, 6),
	both("Box", 0, 4),
	both("Diamond", 0, 8),
	both("Plus", 0, 13),
];
const LINES = [both("Horizontal", 10), both("Vertical", 5)];
const SPLITS = [
	both("Vertical In", 21),
	both("Vertical Out", 37),
	both("Horizontal In", 26),
	both("Horizontal Out", 42),
];
const SPOKES = [1, 2, 3, 4, 8].map((count) =>
	both(count === 1 ? "1 Spoke" : `${count} Spokes`, count),
);
const STRIPS = [
	both("Left Down", 12),
	both("Left Up", 9),
	both("Right Down", 6),
	both("Right Up", 3),
];
const FLOATS = [
	{ entrance: "Float Up", exit: "Float Down", subtype: 0, exitSubtype: 0, presetId: 42 },
	{ entrance: "Float Down", exit: "Float Up", subtype: 0, exitSubtype: 0, presetId: 47 },
];
const CENTRES = [
	{ entrance: "Object Centre", exit: "Object Centre", subtype: 16, exitSubtype: 32 },
	{ entrance: "Slide Centre", exit: "Slide Centre", subtype: 528, exitSubtype: 544 },
];
const ZOOMS = [
	{ entrance: "In", exit: "Out", subtype: 16, exitSubtype: 32 },
	{
		entrance: "In From Screen Centre",
		exit: "Out To Screen Centre",
		subtype: 528,
		exitSubtype: 544,
	},
	{ entrance: "In Slightly", exit: "Out Slightly", subtype: 272, exitSubtype: 288 },
	{ entrance: "Out", exit: "In", subtype: 32, exitSubtype: 16 },
	{
		entrance: "Out From Screen Bottom",
		exit: "In To Screen Bottom",
		subtype: 36,
		exitSubtype: 20,
	},
	{ entrance: "Out Slightly", exit: "In Slightly", subtype: 288, exitSubtype: 272 },
];

/** The words of an option in the filters' own spelling, such as inVertical for Vertical In. */
const FILTER_WORDS: Readonly<Record<string, string>> = {
	"Vertical In": "inVertical",
	"Vertical Out": "outVertical",
	"Horizontal In": "inHorizontal",
	"Horizontal Out": "outHorizontal",
	"Left Down": "downLeft",
	"Left Up": "upLeft",
	"Right Down": "downRight",
	"Right Up": "upRight",
	"From Bottom": "down",
	"From Left": "left",
	"From Right": "right",
	"From Top": "up",
};

/** The word of a filter for the option chosen of several. */
function word(chosen: ReadonlySet<string>): string {
	const name = [...chosen][0] ?? "";
	return FILTER_WORDS[name] ?? name.toLowerCase();
}

/** Comes out from behind one of its own sides. */
function peek(chosen: ReadonlySet<string>): EffectPart[] {
	const [side = "Bottom"] = sidesIn(chosen);
	const ways = {
		Bottom: ["ppt_y", `${Y}+${HEIGHT}*1.125`, "up"],
		Top: ["ppt_y", `${Y}-${HEIGHT}*1.125`, "down"],
		Left: ["ppt_x", `${X}-${WIDTH}*1.125`, "right"],
		Right: ["ppt_x", `${X}+${WIDTH}*1.125`, "left"],
	} as const;
	const [attribute, start, way] = ways[side];
	return [
		through(attribute, [start, attribute === "ppt_x" ? X : Y], 500),
		filter(`wipe(${way})`, 500),
	];
}

/** Grows from its middle line, or from one of its sides. */
function stretch(chosen: ReadonlySet<string>): EffectPart[] {
	const [side] = sidesIn(chosen);
	if (side === undefined) return [through("ppt_w", ["0", WIDTH], 500)];
	const isAcross = side === "Left" || side === "Right";
	const [place, size, attribute, length] = isAcross
		? (["ppt_x", "ppt_w", X, WIDTH] as const)
		: (["ppt_y", "ppt_h", Y, HEIGHT] as const);
	const sign = side === "Left" || side === "Top" ? "-" : "+";
	return [
		through(place, [`${attribute}${sign}${length}/2`, attribute], 500),
		through(size, ["0", length], 500),
	];
}

/** How large an object starts with each option of Basic Zoom, as a share of its size. */
const ZOOM_STARTS: Readonly<Record<string, string>> = {
	In: "0",
	"In From Screen Centre": "0",
	"In Slightly": "2/3",
	Out: "4",
	"Out From Screen Bottom": "4",
	"Out Slightly": "4/3",
};

function basicZoom(chosen: ReadonlySet<string>): EffectPart[] {
	const name = [...chosen][0] ?? "In";
	const parts = growing(500, ZOOM_STARTS[name]);
	if (!name.includes("Screen")) return parts;
	const bottom = name.endsWith("Bottom") ? "1+(4*#ppt_h)/2" : "0.5";
	return [...parts, through("ppt_x", ["0.5", X], 500), through("ppt_y", [bottom, Y], 500)];
}

const TO_CENTRE = [through("ppt_x", ["0.5", X], 500), through("ppt_y", ["0.5", Y], 500)];

/** Falls, and springs up less high each time. */
const BOUNCES: readonly EffectPart[] = [
	filter("wipe(down)", 580),
	through("ppt_x", [`${X}-0.25`, X], 1822),
	{
		kind: "value",
		attribute: "ppt_y",
		time: 664,
		keys: [
			[0, "0.5"],
			[100, "1"],
		],
		formula: `${Y}-sin(pi*$)/3`,
	},
	{ ...along("ppt_y", `${Y}-sin(pi*$)/9`, 664), after: 664 },
	{ ...along("ppt_y", `${Y}-sin(pi*$)/27`, 332), after: 1328 },
	{ ...along("ppt_y", `${Y}-sin(pi*$)/81`, 340), after: 1660 },
];

/** An effect without options. */
function plain(
	presetId: number,
	names: readonly [entrance: string, exit: string],
	group: EffectGroup,
	parts: readonly EffectPart[],
): RevealEffect {
	return { presetId, entrance: names[0], exit: names[1], group, options: [], parts: () => parts };
}

/** An effect that shows an object through a filter whose word one option tells. */
function filtered(
	presetId: number,
	name: string,
	options: readonly RevealOption[],
	parts: RevealEffect["parts"],
): RevealEffect {
	return { presetId, entrance: name, exit: name, group: "Basic", options: [options], parts };
}

const fade = (time: number) => filter("fade", time);

/** The effects that bring objects in and take them away, with the numbers and names that PowerPoint gives them. */
export const REVEAL_EFFECTS: readonly RevealEffect[] = [
	plain(1, ["Appear", "Disappear"], "Basic", []),
	filtered(3, "Blinds", LINES, (chosen) => [filter(`blinds(${word(chosen)})`, 500)]),
	filtered(5, "Checkerboard", [both("Across", 10), both("Down", 5)], (chosen) => [
		filter(`checkerboard(${word(chosen)})`, 500),
	]),
	{
		presetId: 7,
		entrance: "Crawl In",
		exit: "Crawl Out",
		group: "Basic",
		options: [sideOptions(SIDES, "To")],
		parts: (chosen) => fromOutside(chosen, 5000),
	},
	plain(9, ["Dissolve In", "Dissolve Out"], "Basic", [filter("dissolve", 500)]),
	plain(11, ["Flash Once", "Flash Once"], "Basic", [
		{ kind: "filter", filter: "fade", time: 1000, strength: "0, 1; .98, 1; 1, 0" },
	]),
	{
		presetId: 2,
		entrance: "Fly In",
		exit: "Fly Out",
		group: "Basic",
		options: [sideOptions({ ...SIDES, ...CORNERS }, "To")],
		parts: (chosen) => fromOutside(chosen, 500),
	},
	{
		presetId: 12,
		entrance: "Peek In",
		exit: "Peek Out",
		group: "Basic",
		options: [sideOptions(SIDES, "To")],
		parts: peek,
	},
	filtered(14, "Random Bars", LINES, (chosen) => [filter(`randombar(${word(chosen)})`, 500)]),
	{
		presetId: 6,
		entrance: "Shape",
		exit: "Shape",
		group: null,
		options: [IN_OUT, SHAPES],
		parts(chosen) {
			const shape = SHAPES.find(({ entrance }) => chosen.has(entrance))?.entrance ?? "Circle";
			return [filter(`${shape.toLowerCase()}(${chosen.has("Out") ? "out" : "in"})`, 2000)];
		},
	},
	filtered(16, "Split", SPLITS, (chosen) => [filter(`barn(${word(chosen)})`, 500)]),
	filtered(18, "Strips", STRIPS, (chosen) => [filter(`strips(${word(chosen)})`, 500)]),
	plain(20, ["Wedge", "Wedge"], "Basic", [filter("wedge", 2000)]),
	filtered(21, "Wheel", SPOKES, (chosen) => [
		filter(`wheel(${Number.parseInt([...chosen][0] ?? "1", 10)})`, 2000),
	]),
	filtered(22, "Wipe", sideOptions(SIDES, "From"), (chosen) => [
		filter(`wipe(${word(chosen)})`, 500),
	]),
	plain(55, ["Expand", "Contract"], "Subtle", [
		through("ppt_w", [`${WIDTH}*0.7`, WIDTH], 1000),
		fade(1000),
	]),
	plain(10, ["Fade", "Fade"], "Subtle", [fade(500)]),
	plain(45, ["Swivel", "Swivel"], "Subtle", [
		fade(2000),
		along("ppt_w", `${WIDTH}*sin(2.5*pi*$)`, 2000),
	]),
	{
		presetId: 53,
		entrance: "Zoom",
		exit: "Zoom",
		group: "Subtle",
		options: [CENTRES],
		parts: (chosen) => [
			...growing(500),
			fade(500),
			...(chosen.has("Slide Centre") ? TO_CENTRE : []),
		],
	},
	{
		presetId: 23,
		entrance: "Basic Zoom",
		exit: "Basic Zoom",
		group: "Moderate",
		options: [ZOOMS],
		parts: basicZoom,
	},
	plain(43, ["Centre Revolve", "Centre Revolve"], "Moderate", [
		fade(1000),
		along("ppt_x", `${X}+sin(2*pi*$)*(1-$)/5`, 1000),
		along("ppt_y", `${Y}+cos(2*pi*$)*(1-$)/5`, 1000),
	]),
	plain(27, ["Colour Typewriter", "Colour Typewriter"], "Moderate", [
		filter("wipe(left)", 500),
		{ kind: "colour", attribute: "style.color", scheme: "accent2", time: 250, returns: true },
	]),
	plain(50, ["Compress", "Stretchy"], "Moderate", [
		through("ppt_w", [`${WIDTH}+0.3`, WIDTH], 1000),
		fade(1000),
	]),
	plain(29, ["Ease In", "Ease Out"], "Moderate", [
		{ ...through("ppt_x", [`${X}-0.2`, X], 500), decelerates: 1 },
		fade(500),
	]),
	{
		presetId: 42,
		entrance: "Float In",
		exit: "Float Out",
		group: null,
		options: [FLOATS],
		parts: (chosen) => [
			fade(1000),
			through("ppt_y", [`${Y}${chosen.has("Float Down") ? "-" : "+"}0.1`, Y], 1000),
		],
	},
	plain(31, ["Grow & Turn", "Shrink & Turn"], "Moderate", [
		...growing(1000),
		turning(90, 1000),
		fade(1000),
	]),
	plain(37, ["Rise Up", "Sink Down"], "Moderate", [
		fade(1000),
		{ ...through("ppt_y", [`${Y}+1`, `${Y}-0.03`], 900), decelerates: 1 },
		{ ...through("ppt_y", [`${Y}-0.03`, Y], 100), after: 900, accelerates: 1 },
	]),
	plain(49, ["Spinner", "Spinner"], "Moderate", [...growing(1000), turning(360, 1000), fade(1000)]),
	{
		presetId: 17,
		entrance: "Stretch",
		exit: "Collapse",
		group: "Moderate",
		options: [[both("Across", 10), ...sideOptions(SIDES, "To")]],
		parts: stretch,
	},
	plain(40, ["Unfold", "Unfold"], "Moderate", [
		through("ppt_x", [`${X}-${WIDTH}/2`, X], 1000),
		through("ppt_w", [`${WIDTH}*0.1`, WIDTH], 1000),
		fade(1000),
	]),
	basicSwivel(),
	plain(25, ["Boomerang", "Boomerang"], "Exciting", [
		...growing(1000, "0.05"),
		turning(-90, 1000),
		through("ppt_x", [`${X}+0.4`, `${X}-0.05`, X], 1000),
		through("ppt_y", [`${Y}-0.2`, `${Y}+0.1`, Y], 1000),
		fade(1000),
	]),
	plain(26, ["Bounce", "Bounce"], "Exciting", BOUNCES),
	plain(28, ["Credits", "Credits"], "Exciting", [
		through("ppt_y", [OUTSIDE.Bottom, OUTSIDE.Top], 15_000),
	]),
	plain(52, ["Curve Up", "Curve Down"], "Exciting", [
		...growing(1000, "2.5"),
		along("ppt_x", `${X}+(1-$)*(0.5-${X})`, 1000),
		along("ppt_y", `${Y}+(1-$^2)*(1-${Y}+${HEIGHT})`, 1000),
		fade(1000),
	]),
	plain(38, ["Drop", "Drop"], "Exciting", [
		turning(-45, 500),
		through("ppt_x", [`${X}-0.1`, X], 500),
		{ ...through("ppt_y", [OUTSIDE.Top, Y], 500), accelerates: 1 },
		{ ...along("ppt_y", `${Y}-sin(pi*$)/20`, 500), after: 500 },
	]),
	plain(56, ["Flip", "Flip"], "Exciting", [
		through("ppt_h", [`0-${HEIGHT}`, HEIGHT], 1000),
		through("ppt_y", [`${Y}-0.3`, Y], 1000),
		fade(1000),
	]),
	plain(30, ["Float", "Float"], "Exciting", [
		fade(800),
		turning(-90, 1000),
		through("ppt_x", [`${X}+0.4`, `${X}-0.05`, X], 1000),
		through("ppt_y", [`${Y}-0.4`, `${Y}+0.1`, Y], 1000),
	]),
	plain(58, ["Fold", "Fold"], "Exciting", [
		through("ppt_w", ["0", WIDTH, WIDTH], 1000),
		through("ppt_h", [`${HEIGHT}*0.1`, `${HEIGHT}*0.1`, HEIGHT], 1000),
		fade(500),
	]),
	plain(54, ["Glide", "Glide"], "Exciting", [
		{ ...through("ppt_x", [`${X}-0.3`, X], 1000), decelerates: 1 },
		through("ppt_w", [`${WIDTH}*2`, WIDTH], 1000),
		fade(1000),
	]),
	plain(34, ["Light Speed", "Light Speed"], "Exciting", [
		{ ...through("ppt_x", [OUTSIDE.Right, X], 600), decelerates: 1 },
		through("ppt_w", [`${WIDTH}*1.5`, WIDTH], 1000),
		fade(600),
	]),
	plain(51, ["Magnify", "Magnify"], "Exciting", [
		through("ppt_w", ["0", `${WIDTH}*1.5`, WIDTH], 1000),
		through("ppt_h", ["0", `${HEIGHT}*1.5`, HEIGHT], 1000),
	]),
	plain(35, ["Pinwheel", "Pinwheel"], "Exciting", [
		...growing(1000),
		turning(720, 1000),
		fade(1000),
	]),
	plain(48, ["Sling", "Sling"], "Exciting", [
		turning(180, 1000),
		along("ppt_x", `${X}+cos(pi*$)*(1-$)`, 1000),
		along("ppt_y", `${Y}-sin(pi*$)/4`, 1000),
	]),
	plain(15, ["Spiral In", "Spiral Out"], "Exciting", [
		...growing(1000),
		along("ppt_x", `${X}+(cos(-2*pi*(1-$))*-${X}-sin(-2*pi*(1-$))*(1-${Y}))*(1-$)`, 1000),
		along("ppt_y", `${Y}+(sin(-2*pi*(1-$))*-${X}+cos(-2*pi*(1-$))*(1-${Y}))*(1-$)`, 1000),
	]),
	plain(39, ["Thread", "Thread"], "Exciting", [
		through("ppt_h", [`${HEIGHT}/20`, `${HEIGHT}/20`, HEIGHT], 1000),
		through("ppt_w", [`${WIDTH}+0.3`, WIDTH, WIDTH], 1000),
		through("ppt_x", [`${X}-0.3`, X, X], 1000),
	]),
	plain(41, ["Whip", "Whip"], "Exciting", [
		through("ppt_x", [`${X}+0.3`, `${X}-0.05`, X], 500),
		through("ppt_h", [`${HEIGHT}/10`, `${HEIGHT}*1.2`, HEIGHT], 500),
		fade(500),
	]),
];

/** Turns about its middle line several times. */
function basicSwivel(): RevealEffect {
	return {
		...filtered(19, "Basic Swivel", LINES, (chosen) => {
			const [attribute, size] = chosen.has("Vertical") ? ["ppt_h", HEIGHT] : ["ppt_w", WIDTH];
			return [along(attribute, `${size}*sin(2.5*pi*$)`, 1000)];
		}),
		group: "Exciting",
	};
}
