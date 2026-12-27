import type { SlidesColour } from "@openware/tool-sdk/headless";
import { type OutlinePath, Pen } from "./outline-path.ts";

/**
 * The patterns of Office Open XML in the order the Format Shape pane shows them, by their presets:
 * the name commands take, and the eight rows of eight dots that repeat, each row two hexadecimal
 * digits whose bits are the dots in the foreground colour.
 */
export const PATTERNS = {
	pct5: { name: "5%", rows: "80 00 00 00 08 00 00 00" },
	pct10: { name: "10%", rows: "80 00 08 00 80 00 08 00" },
	pct20: { name: "20%", rows: "88 00 22 00 88 00 22 00" },
	pct25: { name: "25%", rows: "88 22 88 22 88 22 88 22" },
	pct30: { name: "30%", rows: "AA 44 AA 11 AA 44 AA 11" },
	pct40: { name: "40%", rows: "AA 55 AA 51 AA 55 AA 15" },
	pct50: { name: "50%", rows: "AA 55 AA 55 AA 55 AA 55" },
	pct60: { name: "60%", rows: "EE 55 BB 55 EE 55 BB 55" },
	pct70: { name: "70%", rows: "77 DD 77 DD 77 DD 77 DD" },
	pct75: { name: "75%", rows: "77 FF DD FF 77 FF DD FF" },
	pct80: { name: "80%", rows: "7F FF F7 FF 7F FF F7 FF" },
	pct90: { name: "90%", rows: "7F FF FF FF F7 FF FF FF" },
	ltDnDiag: { name: "Light downward diagonal", rows: "88 44 22 11 88 44 22 11" },
	ltUpDiag: { name: "Light upward diagonal", rows: "11 22 44 88 11 22 44 88" },
	dkDnDiag: { name: "Dark downward diagonal", rows: "CC 66 33 99 CC 66 33 99" },
	dkUpDiag: { name: "Dark upward diagonal", rows: "33 66 CC 99 33 66 CC 99" },
	wdDnDiag: { name: "Wide downward diagonal", rows: "C1 E0 70 38 1C 0E 07 83" },
	wdUpDiag: { name: "Wide upward diagonal", rows: "83 07 0E 1C 38 70 E0 C1" },
	ltVert: { name: "Light vertical", rows: "88 88 88 88 88 88 88 88" },
	ltHorz: { name: "Light horizontal", rows: "FF 00 00 00 FF 00 00 00" },
	narVert: { name: "Narrow vertical", rows: "AA AA AA AA AA AA AA AA" },
	narHorz: { name: "Narrow horizontal", rows: "FF 00 FF 00 FF 00 FF 00" },
	dkVert: { name: "Dark vertical", rows: "CC CC CC CC CC CC CC CC" },
	dkHorz: { name: "Dark horizontal", rows: "FF FF 00 00 FF FF 00 00" },
	dashDnDiag: { name: "Dashed downward diagonal", rows: "00 00 88 44 22 11 00 00" },
	dashUpDiag: { name: "Dashed upward diagonal", rows: "00 00 11 22 44 88 00 00" },
	dashHorz: { name: "Dashed horizontal", rows: "F0 00 00 00 0F 00 00 00" },
	dashVert: { name: "Dashed vertical", rows: "80 80 80 80 08 08 08 08" },
	smConfetti: { name: "Small confetti", rows: "80 08 40 02 10 01 20 04" },
	lgConfetti: { name: "Large confetti", rows: "B1 30 03 1B D8 C0 0C 8D" },
	zigZag: { name: "Zig zag", rows: "81 42 24 18 81 42 24 18" },
	wave: { name: "Wave", rows: "00 18 25 C0 00 18 25 C0" },
	diagBrick: { name: "Diagonal brick", rows: "01 02 04 08 18 24 42 81" },
	horzBrick: { name: "Horizontal brick", rows: "FF 80 80 80 FF 08 08 08" },
	weave: { name: "Weave", rows: "88 54 22 45 88 14 22 51" },
	plaid: { name: "Plaid", rows: "AA 55 AA 55 F0 F0 F0 F0" },
	divot: { name: "Divot", rows: "00 10 08 10 00 01 80 01" },
	dotGrid: { name: "Dotted grid", rows: "AA 00 80 00 80 00 80 00" },
	dotDmnd: { name: "Dotted diamond", rows: "80 00 22 00 08 00 22 00" },
	shingle: { name: "Shingle", rows: "03 84 48 30 0C 02 01 01" },
	trellis: { name: "Trellis", rows: "FF 66 FF 99 FF 66 FF 99" },
	sphere: { name: "Sphere", rows: "77 98 F8 F8 77 89 8F 8F" },
	smGrid: { name: "Small grid", rows: "FF 88 88 88 FF 88 88 88" },
	lgGrid: { name: "Large grid", rows: "FF 80 80 80 80 80 80 80" },
	smCheck: { name: "Small checker board", rows: "99 66 66 99 99 66 66 99" },
	lgCheck: { name: "Large checker board", rows: "F0 F0 F0 F0 0F 0F 0F 0F" },
	openDmnd: { name: "Outlined diamond", rows: "82 44 28 10 28 44 82 01" },
	solidDmnd: { name: "Solid diamond", rows: "10 38 7C FE 7C 38 10 00" },
} as const satisfies Readonly<Record<string, { name: string; rows: string }>>;

export type PatternPreset = keyof typeof PATTERNS;

export const PATTERN_PRESETS = Object.keys(PATTERNS) as readonly PatternPreset[];

/** The presets that files may name and the pane does not show, each with the one that it is drawn as. */
const ALIKE: Readonly<Record<string, PatternPreset>> = {
	horz: "ltHorz",
	vert: "ltVert",
	cross: "smGrid",
	dnDiag: "ltDnDiag",
	upDiag: "ltUpDiag",
	diagCross: "openDmnd",
};

/** A pattern in its two colours. */
export interface Pattern {
	readonly preset: PatternPreset;
	readonly foreground: SlidesColour;
	readonly background: SlidesColour;
}

/** The preset that the prst of a file is drawn as. */
export function patternPreset(name: string | undefined): PatternPreset {
	const preset = PATTERN_PRESETS.find((each) => each === name);
	return preset ?? ALIKE[name ?? ""] ?? "pct5";
}

/** How many dots a pattern has across and down before it repeats. */
const DOTS = 8;

/** The size of a dot in points: a pixel of a screen with 96 to the inch. */
const DOT = 0.75;

/** The side of the square that a pattern repeats, in points. */
export const PATTERN_SIDE = DOTS * DOT;

/** Whether a dot of a pattern is in its foreground colour. */
function isForeground(preset: PatternPreset, row: number, column: number): boolean {
	const bits = Number.parseInt(PATTERNS[preset].rows.split(" ")[row] ?? "0", 16);
	return ((bits >> (DOTS - 1 - column)) & 1) === 1;
}

/** The outline of the dots in the foreground colour, in points from the corner of the square that repeats. */
export function patternPath(preset: PatternPreset): OutlinePath {
	const pen = new Pen(DOT);
	for (let row = 0; row < DOTS; row += 1) {
		for (let column = 0; column < DOTS; column += 1) {
			if (!isForeground(preset, row, column)) continue;
			pen.polygon([
				[column, row],
				[column + 1, row],
				[column + 1, row + 1],
				[column, row + 1],
			]);
		}
	}
	return pen.path();
}

/** The colour that a pattern shows at a place, in points from where it starts. */
export function patternColourAt(pattern: Pattern, x: number, y: number): SlidesColour {
	const dotAt = (length: number) => ((Math.floor(length / DOT) % DOTS) + DOTS) % DOTS;
	return isForeground(pattern.preset, dotAt(y), dotAt(x)) ? pattern.foreground : pattern.background;
}
