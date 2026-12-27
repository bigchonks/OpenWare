import { schemeColour } from "./shape-style.ts";
import {
	linesAround,
	linesInside,
	NO_LINE,
	NO_PART_FILL,
	type PartDesign,
	partFill,
	styleLine,
	stylePart,
	themeLine,
} from "./table-style-parts.ts";
import { element, type XmlElement } from "./xml.ts";

// The predefined table styles as Microsoft documents them in [MS-OE376], 2.1.1343. Those of a
// family differ only in their colour, which each function takes as `colour`.

/** The names of the parts of a table style, in the order Office Open XML wants them. */
const PARTS = [
	"wholeTbl",
	"band1H",
	"band1V",
	"band2V",
	"lastCol",
	"firstCol",
	"lastRow",
	"seCell",
	"swCell",
	"firstRow",
	"neCell",
	"nwCell",
] as const;

type Parts = Partial<Readonly<Record<(typeof PARTS)[number], PartDesign>>>;

/** Makes what an a:tblStyle holds, in a colour. */
export type StyleFamily = (colour: string) => readonly XmlElement[];

const BOLD: PartDesign = { isBold: true };
const NO_LINES = { ...linesAround(NO_LINE), ...linesInside(NO_LINE) };

function partsOf(parts: Parts): XmlElement[] {
	return PARTS.flatMap((name) => {
		const design = parts[name];
		return design === undefined ? [] : [stylePart(name, design)];
	});
}

/** The same bands across and down. */
function bands(design: PartDesign): Parts {
	return { band1H: design, band1V: design };
}

/** What lies behind all the cells of a table: a fill of the theme, by its index, and an effect of it. */
function tableBackground(colour: string, fill: number, effect: number): XmlElement {
	return element("a:tblBg", {}, [
		element("a:fillRef", { idx: fill }, [schemeColour(colour)]),
		element("a:effectRef", { idx: effect }, [schemeColour(colour)]),
	]);
}

// Styles without colours of their own

export const noGrid: StyleFamily = () =>
	partsOf({ wholeTbl: { text: "tx1", lines: NO_LINES, fill: NO_PART_FILL } });

export const tableGrid: StyleFamily = (colour) => {
	const line = styleLine(colour);
	const lines = { ...linesAround(line), ...linesInside(line) };
	return partsOf({ wholeTbl: { text: "tx1", lines, fill: NO_PART_FILL } });
};

// Themed styles

export const themedStyle1: StyleFamily = (colour) => {
	const thin = themeLine(1, schemeColour(colour));
	const thick = themeLine(2, schemeColour(colour));
	const around = linesAround(thin);
	const open = linesInside(NO_LINE);
	const column = { ...around, insideH: thin, insideV: NO_LINE };
	const band = partFill(colour, "alpha", 40_000);
	return [
		tableBackground(colour, 2, 1),
		...partsOf({
			wholeTbl: { text: "dk1", lines: { ...around, ...linesInside(thin) }, fill: NO_PART_FILL },
			band1H: { fill: band },
			band1V: { lines: { top: thin, bottom: thin }, fill: band },
			lastCol: { isBold: true, lines: { ...column, left: thick } },
			firstCol: { isBold: true, lines: { ...column, right: thick } },
			lastRow: {
				isBold: true,
				lines: { ...around, ...open, top: thick, bottom: thick },
				fill: NO_PART_FILL,
			},
			firstRow: {
				text: "lt1",
				isBold: true,
				lines: { ...around, ...open, bottom: themeLine(2, schemeColour("lt1")) },
				fill: partFill(colour),
			},
		}),
	];
};

export const themedStyle2: StyleFamily = (colour) => {
	const pale = element("a:schemeClr", { val: colour }, [element("a:tint", { val: 50_000 })]);
	const divider = themeLine(2, schemeColour("lt1"));
	return [
		tableBackground(colour, 3, 3),
		...partsOf({
			wholeTbl: {
				text: "lt1",
				lines: { ...linesAround(themeLine(1, pale)), ...linesInside(NO_LINE) },
				fill: NO_PART_FILL,
			},
			...bands({ fill: partFill("lt1", "alpha", 20_000) }),
			lastCol: { isBold: true, lines: { left: divider } },
			firstCol: { isBold: true, lines: { right: divider } },
			lastRow: { isBold: true, lines: { top: divider }, fill: NO_PART_FILL },
			seCell: { lines: { left: NO_LINE, top: NO_LINE } },
			swCell: { lines: { right: NO_LINE, top: NO_LINE } },
			firstRow: {
				isBold: true,
				lines: { bottom: themeLine(3, schemeColour("lt1")) },
				fill: NO_PART_FILL,
			},
			neCell: { lines: { bottom: NO_LINE } },
		}),
	];
};

// Light styles

export const lightStyle1: StyleFamily = (colour) => {
	const line = styleLine(colour);
	return partsOf({
		wholeTbl: {
			text: "tx1",
			lines: { ...NO_LINES, top: line, bottom: line },
			fill: NO_PART_FILL,
		},
		...bands({ fill: partFill(colour, "alpha", 20_000) }),
		lastCol: BOLD,
		firstCol: BOLD,
		lastRow: { isBold: true, lines: { top: line }, fill: NO_PART_FILL },
		firstRow: { isBold: true, lines: { bottom: line }, fill: NO_PART_FILL },
	});
};

export const lightStyle2: StyleFamily = (colour) => {
	const line = themeLine(1, schemeColour(colour));
	const beside = { lines: { left: line, right: line } };
	return partsOf({
		wholeTbl: {
			text: "tx1",
			lines: { ...linesAround(line), ...linesInside(NO_LINE) },
			fill: NO_PART_FILL,
		},
		band1H: { lines: { top: line, bottom: line } },
		band1V: beside,
		band2V: beside,
		lastCol: BOLD,
		firstCol: BOLD,
		lastRow: { isBold: true, lines: { top: styleLine(colour, "double") } },
		firstRow: {
			text: "bg1",
			isBold: true,
			fill: element("a:fillRef", { idx: 1 }, [schemeColour(colour)]),
		},
	});
};

export const lightStyle3: StyleFamily = (colour) => {
	const line = styleLine(colour);
	const lines = { ...linesAround(line), ...linesInside(line) };
	return partsOf({
		wholeTbl: { text: "tx1", lines, fill: NO_PART_FILL },
		...bands({ fill: partFill(colour, "alpha", 20_000) }),
		lastCol: BOLD,
		firstCol: BOLD,
		lastRow: { isBold: true, lines: { top: styleLine(colour, "double") }, fill: NO_PART_FILL },
		firstRow: { isBold: true, lines: { bottom: styleLine(colour, "medium") }, fill: NO_PART_FILL },
	});
};

// Medium styles

export const mediumStyle1: StyleFamily = (colour) => {
	const line = styleLine(colour);
	return partsOf({
		wholeTbl: {
			text: "dk1",
			lines: { ...linesAround(line), insideH: line, insideV: NO_LINE },
			fill: partFill("lt1"),
		},
		...bands({ fill: partFill(colour, "tint", 20_000) }),
		lastCol: BOLD,
		firstCol: BOLD,
		lastRow: { isBold: true, lines: { top: styleLine(colour, "double") }, fill: partFill("lt1") },
		firstRow: { text: "lt1", isBold: true, fill: partFill(colour) },
	});
};

export const mediumStyle2: StyleFamily = (colour) => {
	const [line, divider] = [styleLine("lt1"), styleLine("lt1", "thick")];
	const heading: PartDesign = { text: "lt1", isBold: true, fill: partFill(colour) };
	return partsOf({
		wholeTbl: {
			text: "dk1",
			lines: { ...linesAround(line), ...linesInside(line) },
			fill: partFill(colour, "tint", 20_000),
		},
		...bands({ fill: partFill(colour, "tint", 40_000) }),
		lastCol: heading,
		firstCol: heading,
		lastRow: { ...heading, lines: { top: divider } },
		firstRow: { ...heading, lines: { bottom: divider } },
	});
};

export const mediumStyle3: StyleFamily = (colour) => {
	const line = styleLine("dk1", "medium");
	const heading: PartDesign = { text: "lt1", isBold: true, fill: partFill(colour) };
	const corner: PartDesign = { text: "dk1", isBold: true };
	return partsOf({
		wholeTbl: {
			text: "dk1",
			lines: { ...NO_LINES, top: line, bottom: line },
			fill: partFill("lt1"),
		},
		...bands({ fill: partFill("dk1", "tint", 20_000) }),
		lastCol: heading,
		firstCol: heading,
		lastRow: { isBold: true, lines: { top: styleLine("dk1", "double") }, fill: partFill("lt1") },
		seCell: corner,
		swCell: corner,
		firstRow: { ...heading, lines: { bottom: line } },
	});
};

export const mediumStyle4: StyleFamily = (colour) => {
	const line = styleLine(colour);
	const pale = partFill(colour, "tint", 20_000);
	return partsOf({
		wholeTbl: {
			text: "dk1",
			lines: { ...linesAround(line), ...linesInside(line) },
			fill: pale,
		},
		...bands({ fill: partFill(colour, "tint", 40_000) }),
		lastCol: BOLD,
		firstCol: BOLD,
		lastRow: { isBold: true, lines: { top: styleLine(colour, "medium") }, fill: pale },
		firstRow: { isBold: true, fill: pale },
	});
};

// Dark styles

/** The fills of Dark Style 1, which are tints of Text 1 and shades of the accents. */
function darkFills(colour: string) {
	if (colour === "dk1") {
		const heading = partFill(colour, "tint", 60_000);
		return {
			whole: partFill(colour, "tint", 20_000),
			band: partFill(colour, "tint", 40_000),
			column: heading,
			total: heading,
		};
	}
	const darker = partFill(colour, "shade", 60_000);
	return {
		whole: partFill(colour),
		band: darker,
		column: darker,
		total: partFill(colour, "shade", 40_000),
	};
}

export const darkStyle1: StyleFamily = (colour) => {
	const { whole, band, column, total } = darkFills(colour);
	const divider = styleLine("lt1", "medium");
	return partsOf({
		wholeTbl: { text: "lt1", lines: NO_LINES, fill: whole },
		...bands({ fill: band }),
		lastCol: { isBold: true, lines: { left: divider }, fill: column },
		firstCol: { isBold: true, lines: { right: divider }, fill: column },
		lastRow: { isBold: true, lines: { top: divider }, fill: total },
		seCell: { lines: { left: NO_LINE } },
		swCell: { lines: { right: NO_LINE } },
		firstRow: { isBold: true, lines: { bottom: divider }, fill: partFill("dk1") },
		neCell: { lines: { left: NO_LINE } },
		nwCell: { lines: { right: NO_LINE } },
	});
};

/** Dark Style 2, whose header row has a colour of its own. */
export function darkStyle2(heading: string): StyleFamily {
	return (colour) => {
		const pale = partFill(colour, "tint", 20_000);
		return partsOf({
			wholeTbl: { text: "dk1", lines: NO_LINES, fill: pale },
			...bands({ fill: partFill(colour, "tint", 40_000) }),
			lastCol: BOLD,
			firstCol: BOLD,
			lastRow: { isBold: true, lines: { top: styleLine("dk1", "double") }, fill: pale },
			firstRow: { text: "lt1", isBold: true, fill: partFill(heading) },
		});
	};
}
