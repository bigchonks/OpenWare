/** A mask with its options, as the transitions of the same look name them. */
interface NamedMask {
	readonly name: string;
	readonly options: readonly string[];
}

/** The sides that wipes and slides start at. A wipe down, as files have it, starts at the bottom. */
const SIDES: Readonly<Record<string, string>> = {
	down: "Bottom",
	up: "Top",
	left: "Left",
	right: "Right",
	fromBottom: "Bottom",
	fromTop: "Top",
	fromLeft: "Left",
	fromRight: "Right",
};

/** The corners that strips start at, by the way they go. */
const CORNERS: Readonly<Record<string, string>> = {
	downLeft: "Top-Right",
	downRight: "Top-Left",
	upLeft: "Bottom-Right",
	upRight: "Bottom-Left",
};

const SPLITS: Readonly<Record<string, string>> = {
	inVertical: "Vertical In",
	outVertical: "Vertical Out",
	inHorizontal: "Horizontal In",
	outHorizontal: "Horizontal Out",
};

function sideMask({ detail }: Filter): NamedMask {
	return { name: "Wipe", options: [`From ${SIDES[detail] ?? "Bottom"}`] };
}

/** A mask of bars that run across, or down for vertical ones. */
function barMask(name: string) {
	return ({ detail }: Filter): NamedMask => ({
		name,
		options: detail === "vertical" ? ["Vertical"] : [],
	});
}

/** A shape that grows from the middle, or closes in on it. */
function shapeMask(name: string) {
	return ({ detail }: Filter): NamedMask => ({
		name: "Shape",
		options: [name, detail === "in" ? "In" : "Out"],
	});
}

/** A filter as a file writes it, such as wipe(down). */
interface Filter {
	readonly name: string;
	/** What stands in its brackets, or empty. */
	readonly detail: string;
}

const MASKS: ReadonlyMap<string, (filter: Filter) => NamedMask> = new Map([
	["wipe", sideMask],
	["slide", sideMask],
	["barn", ({ detail }) => ({ name: "Split", options: [SPLITS[detail] ?? "Vertical In"] })],
	["blinds", barMask("Blinds")],
	["randombar", barMask("Random Bars")],
	[
		"checkerboard",
		({ detail }) => ({ name: "Chequerboard", options: detail === "down" ? [] : ["From Left"] }),
	],
	["circle", shapeMask("Circle")],
	["box", shapeMask("Box")],
	["diamond", shapeMask("Diamond")],
	["plus", shapeMask("Plus")],
	["wheel", ({ detail }) => ({ name: "Clock", options: [`${detail} Spokes`] })],
	["wedge", () => ({ name: "Clock", options: ["Wedge"] })],
	["strips", ({ detail }) => ({ name: "Strips", options: [`From ${CORNERS[detail]}`] })],
	["dissolve", () => ({ name: "Dissolve", options: [] })],
]);

/** The mask that uncovers an object as a filter of a file does, or undefined for a filter that Slides does not draw. */
export function filterMask(filter: string): NamedMask | undefined {
	const [, name = "", detail = ""] = /^(\w+)(?:\((\w*)\))?$/.exec(filter) ?? [];
	return MASKS.get(name)?.({ name, detail });
}
