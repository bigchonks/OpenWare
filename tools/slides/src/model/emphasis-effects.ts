import type { EffectPart } from "./effect-parts.ts";
import { THEME_COLOURS } from "./named-colour.ts";
import type { EffectGroup } from "./reveal-effects.ts";

/** An effect on an object that shows before and after it. */
export interface EmphasisEffect {
	readonly presetId: number;
	readonly name: string;
	readonly group: EffectGroup;
	/** Its options, one of each list chosen. */
	readonly options: readonly (readonly string[])[];
	/** The options it has at first. */
	readonly usual: readonly string[];
	/** Whether it changes the text of an object alone. */
	readonly isForText: boolean;
	/** Whether the letters of the text play it one after another. */
	readonly isByLetter?: boolean;
	parts(chosen: ReadonlySet<string>): readonly EffectPart[];
}

const FILL = "fillcolor";
const LINE = "stroke.color";
const TEXT = "style.color";
const EVERY_COLOUR = [TEXT, FILL, LINE] as const;

const COLOUR_NAMES = Object.keys(THEME_COLOURS) as (keyof typeof THEME_COLOURS)[];

const TURNS: Readonly<Record<string, number>> = {
	"Quarter Spin": 90,
	"Half Spin": 180,
	"Full Spin": 360,
	"Two Spins": 720,
};
const SIZES: Readonly<Record<string, number>> = {
	Tiny: 25,
	Smaller: 50,
	Larger: 150,
	Huge: 400,
};
const TRANSPARENCIES: Readonly<Record<string, number>> = {
	"25%": 0.75,
	"50%": 0.5,
	"75%": 0.25,
	"100%": 0,
};

/** The number of a table that one of the chosen options names. */
function chosenNumber(table: Readonly<Record<string, number>>, chosen: ReadonlySet<string>) {
	return Object.entries(table).find(([name]) => chosen.has(name))?.[1] ?? 0;
}

function spin(chosen: ReadonlySet<string>): EffectPart[] {
	const degrees = chosenNumber(TURNS, chosen);
	const way = chosen.has("Counterclockwise") ? -1 : 1;
	return [{ kind: "turn", degrees: way * degrees, time: 2000 }];
}

function grow(chosen: ReadonlySet<string>): EffectPart[] {
	const size = chosenNumber(SIZES, chosen);
	return [
		{
			kind: "scale",
			x: chosen.has("Vertical") ? 100 : size,
			y: chosen.has("Horizontal") ? 100 : size,
			time: 2000,
		},
	];
}

/** Turns one way and the other, less than a hand's width. */
const TEETERS: readonly EffectPart[] = [2, -4, 4, -4, 2].map((degrees, index) => ({
	kind: "turn",
	degrees,
	time: index === 0 || index === 4 ? 125 : 250,
	after: index === 0 ? 0 : 250 * index - 125,
}));

/** What switches on a part of an object that has a colour to change. */
const SWITCHES: Readonly<Record<string, readonly (readonly [attribute: string, value: string])[]>> =
	{
		[FILL]: [
			["fill.type", "solid"],
			["fill.on", "true"],
		],
		[LINE]: [["stroke.on", "true"]],
	};

function switchedOn(attributes: readonly string[], time: number): EffectPart[] {
	return attributes
		.flatMap((each) => SWITCHES[each] ?? [])
		.map(([attribute, value]) => ({ kind: "set", attribute, value, time }));
}

/** Gives parts of an object the theme colour that is chosen. */
function coloured(attributes: readonly string[], time: number, returns = false) {
	return (chosen: ReadonlySet<string>): EffectPart[] => {
		const name = COLOUR_NAMES.find((each) => chosen.has(each)) ?? "Accent 2";
		const { scheme } = THEME_COLOURS[name];
		const colours = attributes.map(
			(attribute): EffectPart => ({ kind: "colour", attribute, scheme, time, returns }),
		);
		return [...colours, ...switchedOn(attributes, returns ? 2 * time : time)];
	};
}

/** Changes the hue, saturation and lightness of every colour of an object. */
function shifted(by: readonly [number, number, number]) {
	return (): EffectPart[] =>
		EVERY_COLOUR.map((attribute) => ({ kind: "shift", attribute, by, time: 500 }));
}

/** An effect without options. */
function plain(
	presetId: number,
	name: string,
	group: EffectGroup,
	parts: EmphasisEffect["parts"],
): EmphasisEffect {
	return { presetId, name, group, options: [], usual: [], isForText: false, parts };
}

/** An effect that gives a theme colour, Accent 2 at first. */
function colouring(
	presetId: number,
	name: string,
	group: EffectGroup,
	parts: EmphasisEffect["parts"],
): EmphasisEffect {
	return { ...plain(presetId, name, group, parts), options: [COLOUR_NAMES], usual: ["Accent 2"] };
}

const FOR_TEXT = { isForText: true } as const;
const BY_LETTER = { isForText: true, isByLetter: true } as const;

/** The effects on objects that show already, in the order of the Emphasis menu, then those that its dialog has besides. */
export const EMPHASIS_EFFECTS: readonly EmphasisEffect[] = [
	plain(26, "Pulse", "Subtle", () => [
		{
			kind: "filter",
			filter: "fade",
			time: 500,
			strength: "0, 0; .2, .5; .8, .5; 1, 0",
			ends: true,
		},
		{ kind: "scale", x: 105, y: 105, time: 250, returns: true },
	]),
	colouring(27, "Colour Pulse", "Moderate", coloured(EVERY_COLOUR, 250, true)),
	plain(32, "Teeter", "Moderate", () => TEETERS),
	{
		...plain(8, "Spin", "Basic", spin),
		options: [["Clockwise", "Counterclockwise"], Object.keys(TURNS)],
		usual: ["Clockwise", "Full Spin"],
	},
	{
		...plain(6, "Grow/Shrink", "Basic", grow),
		options: [["Horizontal", "Vertical", "Both"], Object.keys(SIZES)],
		usual: ["Both", "Larger"],
	},
	plain(25, "Desaturate", "Subtle", shifted([0, -70, 0])),
	plain(24, "Darken", "Subtle", shifted([0, -12.5, -25])),
	plain(30, "Lighten", "Subtle", shifted([0, 12.5, 25])),
	{
		...plain(9, "Transparency", "Basic", (chosen) => [
			{
				kind: "set",
				attribute: "style.opacity",
				value: String(chosenNumber(TRANSPARENCIES, chosen)),
				time: 500,
			},
		]),
		options: [Object.keys(TRANSPARENCIES)],
		usual: ["50%"],
	},
	colouring(19, "Object Colour", "Subtle", coloured(EVERY_COLOUR, 500)),
	plain(21, "Complementary Colour", "Subtle", shifted([120, 0, 0])),
	colouring(7, "Line Colour", "Basic", coloured([LINE], 2000)),
	colouring(1, "Fill Colour", "Basic", coloured([FILL], 2000)),
	{ ...colouring(16, "Brush Colour", "Subtle", coloured([TEXT], 500)), ...BY_LETTER },
	{ ...colouring(3, "Font Colour", "Basic", coloured([TEXT], 2000)), ...FOR_TEXT },
	{
		...plain(18, "Underline", "Subtle", () => [
			{ kind: "set", attribute: "style.textDecorationUnderline", value: "true", time: 500 },
		]),
		...BY_LETTER,
	},
	{
		...plain(10, "Bold Flash", "Subtle", () => [
			{ kind: "set", attribute: "style.fontWeight", value: "bold", time: 1000, ends: true },
		]),
		...FOR_TEXT,
	},
	{
		...plain(15, "Bold Reveal", "Exciting", () => [
			{ kind: "set", attribute: "style.fontWeight", value: "bold", time: 500 },
		]),
		...BY_LETTER,
	},
	{
		...plain(34, "Wave", "Exciting", () => [
			{ kind: "move", path: "M 0 0 L 0 -0.07213", time: 250, returns: true },
		]),
		...BY_LETTER,
	},
	plain(22, "Complementary Colour 2", "Subtle", shifted([-120, 0, 0])),
	plain(23, "Contrasting Colour", "Subtle", shifted([180, 0, 0])),
	{
		...colouring(28, "Grow With Colour", "Moderate", (chosen) => [
			{ kind: "scale", x: 150, y: 150, time: 1000 },
			...coloured([TEXT], 1000)(chosen),
		]),
		...FOR_TEXT,
	},
	plain(36, "Shimmer", "Moderate", () => [
		{ kind: "scale", x: 80, y: 100, time: 250, returns: true },
	]),
	plain(35, "Blink", "Exciting", () => [
		{
			kind: "filter",
			filter: "fade",
			time: 1000,
			strength: "0, 0; .25, 1; .75, 1; 1, 0",
			ends: true,
		},
	]),
];

/** How many of the effects above, from the first, the Emphasis menu has. */
export const EMPHASIS_MENU_LENGTH = 19;
