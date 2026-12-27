import { type AttributeValue, element, type XmlElement } from "./xml.ts";

/** The submenus of the Transitions menu, in order. */
export const TRANSITION_GROUPS = ["Subtle", "Exciting", "Dynamic Content"] as const;

export type TransitionGroup = (typeof TRANSITION_GROUPS)[number];

/** What choosing an effect option changes in how a transition is written. */
interface OptionWriting {
	readonly attributes?: Readonly<Record<string, AttributeValue>>;
	/** The element it is written as, for an option that has one of its own. */
	readonly element?: string;
	/** Whether it runs inwards though its element has no attribute that tells, which a mark beside the element does. */
	readonly isInward?: boolean;
}

/** Effect options of which one is chosen, by the names that Effect Options shows. The first is the usual one. */
type OptionGroup = Readonly<Record<string, OptionWriting>>;

/** A transition of the menu, and how a file writes it. */
interface TransitionKind {
	readonly group: TransitionGroup;
	/** How long it lasts unless it is set to another time, in seconds. */
	readonly duration: number;
	/** The effect's element, with the attributes that it has whatever option is chosen. */
	readonly element: string;
	readonly attributes?: Readonly<Record<string, AttributeValue>>;
	readonly options?: readonly OptionGroup[];
}

/** The effect of a transition as a file writes it. */
export interface WrittenEffect {
	readonly element: XmlElement;
	readonly isInward: boolean;
}

/** A transition of the menu with an option of each of its groups. */
export interface TransitionChoice {
	readonly name: TransitionName;
	readonly options: readonly TransitionOption[];
}

/** Where the incoming slide comes from, by the direction in which it then moves. */
const FROM_LEFT = { "From Left": { attributes: { dir: "r" } } } as const;
const FROM_RIGHT = { "From Right": { attributes: { dir: "l" } } } as const;
const FROM_TOP = { "From Top": { attributes: { dir: "d" } } } as const;
const FROM_BOTTOM = { "From Bottom": { attributes: { dir: "u" } } } as const;

const FROM_CORNERS = {
	"From Top-Left": { attributes: { dir: "rd" } },
	"From Top-Right": { attributes: { dir: "ld" } },
	"From Bottom-Left": { attributes: { dir: "ru" } },
	"From Bottom-Right": { attributes: { dir: "lu" } },
} as const;

/** A wipe from a corner has an element of its own. */
const WIPED_FROM_CORNERS = {
	"From Top-Left": { element: "p:strips", attributes: { dir: "rd" } },
	"From Top-Right": { element: "p:strips", attributes: { dir: "ld" } },
	"From Bottom-Left": { element: "p:strips", attributes: { dir: "ru" } },
	"From Bottom-Right": { element: "p:strips", attributes: { dir: "lu" } },
} as const;

const FROM_SIDES = { ...FROM_RIGHT, ...FROM_LEFT } as const;
const FROM_RIGHT_FIRST = { ...FROM_RIGHT, ...FROM_TOP, ...FROM_LEFT, ...FROM_BOTTOM } as const;
const FROM_LEFT_FIRST = { ...FROM_LEFT, ...FROM_RIGHT, ...FROM_TOP, ...FROM_BOTTOM } as const;
const FROM_BOTTOM_FIRST = { ...FROM_BOTTOM, ...FROM_LEFT, ...FROM_RIGHT, ...FROM_TOP } as const;

const TO_SIDES = {
	Right: { attributes: { dir: "r" } },
	Left: { attributes: { dir: "l" } },
} as const;

const IN_OR_OUT = {
	In: { attributes: { dir: "in" } },
	Out: { attributes: { dir: "out" } },
} as const;

const VERTICAL_FIRST = {
	Vertical: { attributes: { dir: "vert" } },
	Horizontal: { attributes: { dir: "horz" } },
} as const;

const THROUGH_BLACK = {
	Smoothly: {},
	"Through Black": { attributes: { thruBlk: 1 } },
} as const;

/** The options of a p15:prstTrans, which runs the other way when it is inverted. */
const LEFT_INVERTED = { Left: {}, Right: { attributes: { invX: 1 } } } as const;
const RIGHT_INVERTED = { Right: {}, Left: { attributes: { invX: 1 } } } as const;

const PRESET = "p15:prstTrans";

/** Every transition by its name in the menu, in the menu's order. */
const KINDS = {
	Morph: {
		group: "Subtle",
		duration: 2,
		element: "p159:morph",
		options: [
			{
				Objects: { attributes: { option: "byObject" } },
				Words: { attributes: { option: "byWord" } },
				Characters: { attributes: { option: "byChar" } },
			},
		],
	},
	Fade: { group: "Subtle", duration: 0.7, element: "p:fade", options: [THROUGH_BLACK] },
	Push: { group: "Subtle", duration: 1, element: "p:push", options: [FROM_BOTTOM_FIRST] },
	Wipe: {
		group: "Subtle",
		duration: 1,
		element: "p:wipe",
		options: [{ ...FROM_RIGHT_FIRST, ...WIPED_FROM_CORNERS }],
	},
	Split: {
		group: "Subtle",
		duration: 1.5,
		element: "p:split",
		options: [
			{
				"Vertical Out": { attributes: { orient: "vert", dir: "out" } },
				"Vertical In": { attributes: { orient: "vert", dir: "in" } },
				"Horizontal Out": { attributes: { orient: "horz", dir: "out" } },
				"Horizontal In": { attributes: { orient: "horz", dir: "in" } },
			},
		],
	},
	Reveal: {
		group: "Subtle",
		duration: 3.4,
		element: "p14:reveal",
		options: [THROUGH_BLACK, FROM_SIDES],
	},
	Cut: {
		group: "Subtle",
		duration: 0.1,
		element: "p:cut",
		options: [{ Cut: {}, "Cut Through Black": { attributes: { thruBlk: 1 } } }],
	},
	"Random Bars": {
		group: "Subtle",
		duration: 1,
		element: "p:randomBar",
		options: [VERTICAL_FIRST],
	},
	Shape: {
		group: "Subtle",
		duration: 2,
		element: "p:circle",
		options: [
			{ Circle: {}, Diamond: { element: "p:diamond" }, Plus: { element: "p:plus" } },
			{ Out: {}, In: { isInward: true } },
		],
	},
	Uncover: {
		group: "Subtle",
		duration: 1,
		element: "p:pull",
		options: [{ ...FROM_RIGHT_FIRST, ...FROM_CORNERS }],
	},
	Cover: {
		group: "Subtle",
		duration: 1,
		element: "p:cover",
		options: [{ ...FROM_RIGHT_FIRST, ...FROM_CORNERS }],
	},
	Flash: { group: "Subtle", duration: 2, element: "p14:flash" },
	"Fall Over": {
		group: "Exciting",
		duration: 1.25,
		element: PRESET,
		attributes: { prst: "fallOver" },
		options: [LEFT_INVERTED],
	},
	Drape: {
		group: "Exciting",
		duration: 1.25,
		element: PRESET,
		attributes: { prst: "drape" },
		options: [LEFT_INVERTED],
	},
	Curtains: {
		group: "Exciting",
		duration: 6,
		element: PRESET,
		attributes: { prst: "curtains" },
	},
	Wind: {
		group: "Exciting",
		duration: 2,
		element: PRESET,
		attributes: { prst: "wind" },
		options: [RIGHT_INVERTED],
	},
	Prestige: {
		group: "Exciting",
		duration: 2,
		element: PRESET,
		attributes: { prst: "prestige" },
	},
	Fracture: {
		group: "Exciting",
		duration: 2,
		element: PRESET,
		attributes: { prst: "fracture" },
	},
	Crush: { group: "Exciting", duration: 2, element: PRESET, attributes: { prst: "crush" } },
	"Peel Off": {
		group: "Exciting",
		duration: 1.25,
		element: PRESET,
		attributes: { prst: "peelOff" },
		options: [LEFT_INVERTED],
	},
	"Page Curl": {
		group: "Exciting",
		duration: 1.25,
		element: PRESET,
		options: [
			{
				Double: { attributes: { prst: "pageCurlDouble" } },
				Single: { attributes: { prst: "pageCurlSingle" } },
			},
			LEFT_INVERTED,
		],
	},
	Aeroplane: {
		group: "Exciting",
		duration: 1.25,
		element: PRESET,
		attributes: { prst: "airplane" },
		options: [RIGHT_INVERTED],
	},
	Origami: {
		group: "Exciting",
		duration: 1.25,
		element: PRESET,
		attributes: { prst: "origami" },
		options: [LEFT_INVERTED],
	},
	Dissolve: { group: "Exciting", duration: 1.2, element: "p:dissolve" },
	Chequerboard: {
		group: "Exciting",
		duration: 2.5,
		element: "p:checker",
		options: [
			{
				"From Left": { attributes: { dir: "horz" } },
				"From Top": { attributes: { dir: "vert" } },
			},
		],
	},
	Blinds: { group: "Exciting", duration: 1.6, element: "p:blinds", options: [VERTICAL_FIRST] },
	Clock: {
		group: "Exciting",
		duration: 2,
		element: "p:wheel",
		options: [
			{
				Clockwise: { attributes: { spokes: 1 } },
				Counterclockwise: { element: "p14:wheelReverse", attributes: { spokes: 1 } },
				Wedge: { element: "p:wedge" },
			},
		],
	},
	Ripple: {
		group: "Exciting",
		duration: 1.4,
		element: "p14:ripple",
		options: [{ Centre: { attributes: { dir: "center" } }, ...FROM_CORNERS }],
	},
	Honeycomb: { group: "Exciting", duration: 4.4, element: "p14:honeycomb" },
	Glitter: {
		group: "Exciting",
		duration: 3.9,
		element: "p14:glitter",
		options: [
			{
				Hexagons: { attributes: { pattern: "hexagon" } },
				Diamonds: { attributes: { pattern: "diamond" } },
			},
			FROM_LEFT_FIRST,
		],
	},
	Vortex: {
		group: "Exciting",
		duration: 4,
		element: "p14:vortex",
		options: [FROM_LEFT_FIRST],
	},
	Shred: {
		group: "Exciting",
		duration: 2,
		element: "p14:shred",
		options: [
			{
				Strips: { attributes: { pattern: "strip" } },
				Particles: { attributes: { pattern: "rectangle" } },
			},
			IN_OR_OUT,
		],
	},
	Switch: { group: "Exciting", duration: 1.2, element: "p14:switch", options: [TO_SIDES] },
	Flip: { group: "Exciting", duration: 1.2, element: "p14:flip", options: [TO_SIDES] },
	Gallery: { group: "Exciting", duration: 1.6, element: "p14:gallery", options: [FROM_SIDES] },
	Cube: { group: "Exciting", duration: 1.2, element: "p14:prism", options: [FROM_RIGHT_FIRST] },
	Doors: { group: "Exciting", duration: 1.4, element: "p14:doors", options: [VERTICAL_FIRST] },
	Box: {
		group: "Exciting",
		duration: 1.6,
		element: "p14:prism",
		attributes: { isInverted: 1 },
		options: [FROM_RIGHT_FIRST],
	},
	Comb: {
		group: "Exciting",
		duration: 1,
		element: "p:comb",
		options: [
			{
				Horizontal: { attributes: { dir: "horz" } },
				Vertical: { attributes: { dir: "vert" } },
			},
		],
	},
	Zoom: { group: "Exciting", duration: 2, element: "p14:warp", options: [IN_OR_OUT] },
	Random: { group: "Exciting", duration: 1.5, element: "p:random" },
	Pan: {
		group: "Dynamic Content",
		duration: 1,
		element: "p14:pan",
		options: [FROM_BOTTOM_FIRST],
	},
	"Ferris Wheel": {
		group: "Dynamic Content",
		duration: 2,
		element: "p14:ferris",
		options: [FROM_SIDES],
	},
	Conveyor: {
		group: "Dynamic Content",
		duration: 1.6,
		element: "p14:conveyor",
		options: [FROM_SIDES],
	},
	Rotate: {
		group: "Dynamic Content",
		duration: 2,
		element: "p14:prism",
		attributes: { isContent: 1 },
		options: [FROM_RIGHT_FIRST],
	},
	Window: {
		group: "Dynamic Content",
		duration: 2,
		element: "p14:window",
		options: [VERTICAL_FIRST],
	},
	Orbit: {
		group: "Dynamic Content",
		duration: 1.6,
		element: "p14:prism",
		attributes: { isContent: 1, isInverted: 1 },
		options: [FROM_RIGHT_FIRST],
	},
	"Fly Through": {
		group: "Dynamic Content",
		duration: 0.8,
		element: "p14:flythrough",
		options: [
			{
				In: { attributes: { dir: "in" } },
				Out: { attributes: { dir: "out" } },
				"In with Bounce": { attributes: { dir: "in", hasBounce: 1 } },
				"Out with Bounce": { attributes: { dir: "out", hasBounce: 1 } },
			},
		],
	},
} as const satisfies Readonly<Record<string, TransitionKind>>;

export type TransitionName = keyof typeof KINDS;

/** The names of the options in the groups of `Kind`. */
type OptionsOf<Kind> = Kind extends { readonly options: readonly (infer Group)[] }
	? Group extends unknown
		? keyof Group
		: never
	: never;

/** The name of an effect option of any transition. */
export type TransitionOption = Extract<OptionsOf<(typeof KINDS)[TransitionName]>, string>;

/** The attributes that tell the effects of an element apart, with what one that is left out stands for. */
const USUAL_ATTRIBUTES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	"p:blinds": { dir: "horz" },
	"p:checker": { dir: "horz" },
	"p:comb": { dir: "horz" },
	"p:cover": { dir: "l" },
	"p:cut": { thruBlk: "0" },
	"p:fade": { thruBlk: "0" },
	"p:pull": { dir: "l" },
	"p:push": { dir: "l" },
	"p:randomBar": { dir: "horz" },
	"p:split": { orient: "horz", dir: "out" },
	"p:strips": { dir: "lu" },
	"p:wheel": { spokes: "4" },
	"p:wipe": { dir: "l" },
	"p14:conveyor": { dir: "l" },
	"p14:doors": { dir: "horz" },
	"p14:ferris": { dir: "l" },
	"p14:flip": { dir: "l" },
	"p14:flythrough": { dir: "in", hasBounce: "0" },
	"p14:gallery": { dir: "l" },
	"p14:glitter": { dir: "l", pattern: "diamond" },
	"p14:pan": { dir: "l" },
	"p14:prism": { dir: "l", isContent: "0", isInverted: "0" },
	"p14:reveal": { dir: "l", thruBlk: "0" },
	"p14:ripple": { dir: "center" },
	"p14:shred": { dir: "in", pattern: "strip" },
	"p14:switch": { dir: "l" },
	"p14:vortex": { dir: "l" },
	"p14:warp": { dir: "in" },
	"p14:wheelReverse": { spokes: "4" },
	"p14:window": { dir: "horz" },
	"p15:prstTrans": { prst: "", invX: "0", invY: "0" },
	"p159:morph": { option: "byObject" },
};

const BOOLEANS: Readonly<Record<string, string>> = { true: "1", false: "0" };

/** The names of the transitions in the menu, in order. */
export const TRANSITION_NAMES = Object.keys(KINDS) as readonly TransitionName[];

function kindOf(name: TransitionName): TransitionKind {
	return KINDS[name];
}

/** The submenu of the Transitions menu that a transition is in. */
export function transitionGroup(name: TransitionName): TransitionGroup {
	return kindOf(name).group;
}

/** How long a transition lasts unless it is set to another time, in seconds. */
export function usualDuration(name: TransitionName): number {
	return kindOf(name).duration;
}

/** The names of a transition's effect options, by the groups of which one each is chosen. */
export function optionGroups(name: TransitionName): readonly (readonly TransitionOption[])[] {
	const groups = kindOf(name).options ?? [];
	return groups.map((group) => Object.keys(group) as TransitionOption[]);
}

/** A transition as it is when it is chosen in the menu, with the usual option of each group. */
export function usualChoice(name: TransitionName): TransitionChoice {
	return { name, options: optionGroups(name).flatMap((group) => group.slice(0, 1)) };
}

/** The effect that a file writes for a transition with an option of each of its groups. */
export function writtenEffect({ name, options }: TransitionChoice): WrittenEffect {
	const kind = kindOf(name);
	const chosen = (kind.options ?? []).flatMap((group) =>
		options.flatMap((option) => group[option] ?? []),
	);
	const attributes = chosen.map((option) => option.attributes ?? {});
	return {
		element: element(
			chosen.find((option) => option.element !== undefined)?.element ?? kind.element,
			Object.assign({}, kind.attributes, ...attributes),
		),
		isInward: chosen.some((option) => option.isInward === true),
	};
}

/** What tells an effect apart from all others: its element, and each of its attributes that matters. */
function effectKey({ element: effect, isInward }: WrittenEffect): string {
	const usual = Object.entries(USUAL_ATTRIBUTES[effect.name] ?? {});
	const values = usual.map(([name, value]) => {
		const own = effect.attributes[name] ?? value;
		return `${name}=${BOOLEANS[own] ?? own}`;
	});
	return [effect.name, ...values, ...(isInward ? ["inward"] : [])].join(" ");
}

/** Every way to choose one option of each group. */
function combinations(
	groups: readonly (readonly TransitionOption[])[],
): readonly (readonly TransitionOption[])[] {
	return groups.reduce<readonly (readonly TransitionOption[])[]>(
		(chosen, group) => chosen.flatMap((before) => group.map((option) => [...before, option])),
		[[]],
	);
}

/** Every transition with each choice of its options, by the effect that a file writes for it. */
const CHOICES: ReadonlyMap<string, TransitionChoice> = new Map(
	TRANSITION_NAMES.flatMap((name) =>
		combinations(optionGroups(name)).map((options) => {
			const choice = { name, options };
			return [effectKey(writtenEffect(choice)), choice] as const;
		}),
	),
);

/** The transition of the menu that a file's effect is, or undefined for one that the menu does not list. */
export function choiceOf(effect: WrittenEffect): TransitionChoice | undefined {
	return CHOICES.get(effectKey(effect));
}
