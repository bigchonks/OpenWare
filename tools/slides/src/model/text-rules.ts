import type { SlidesColour } from "@openware/tool-sdk/headless";
import type { PlacedPiece } from "./laid-pieces.ts";
import { type OutlinePath, Pen } from "./outline-path.ts";
import { rectanglePath, type SheetCanvas } from "./sheet-canvas.ts";

/** How a line under text is drawn. */
interface Rule {
	/** The lengths of its dashes and the gaps after them, in its thickness. A line without them is solid. */
	readonly dashes?: readonly number[];
	readonly isWavy?: boolean;
	readonly isHeavy?: boolean;
	readonly isDouble?: boolean;
}

const DOT = [1, 1];
const DASH = [4, 2];
const LONG_DASH = [8, 3];
const DOT_DASH = [4, 2, 1, 2];
const DOT_DOT_DASH = [4, 2, 1, 2, 1, 2];

/** The underlines besides a single line, by what a:rPr's u calls them. */
const RULES: Readonly<Record<string, Rule>> = {
	dbl: { isDouble: true },
	heavy: { isHeavy: true },
	dotted: { dashes: DOT },
	dottedHeavy: { dashes: DOT, isHeavy: true },
	dash: { dashes: DASH },
	dashHeavy: { dashes: DASH, isHeavy: true },
	dashLong: { dashes: LONG_DASH },
	dashLongHeavy: { dashes: LONG_DASH, isHeavy: true },
	dotDash: { dashes: DOT_DASH },
	dotDashHeavy: { dashes: DOT_DASH, isHeavy: true },
	dotDotDash: { dashes: DOT_DOT_DASH },
	dotDotDashHeavy: { dashes: DOT_DOT_DASH, isHeavy: true },
	wavy: { isWavy: true },
	wavyHeavy: { isWavy: true, isHeavy: true },
	wavyDbl: { isWavy: true, isDouble: true },
};

/** How much thicker than others a heavy line is. */
const HEAVY = 2;

/** How long a wave is and how far it swings, in the line's thickness. */
const WAVE_LENGTH = 6;
const WAVE_REACH = 2;

/** The most half waves drawn under one piece of text. */
const MOST_HALF_WAVES = 2000;

/** A line's place and look. Lengths are points. */
interface PlacedRule {
	readonly x: number;
	readonly width: number;
	readonly middle: number;
	readonly thickness: number;
	readonly colour: SlidesColour;
}

function straightPath({ x, width, middle }: PlacedRule): OutlinePath {
	return new Pen()
		.move(x, middle)
		.line([x + width, middle])
		.path();
}

function wavyPath({ x, width, middle, thickness }: PlacedRule): OutlinePath {
	const wanted = Math.ceil((2 * width) / (WAVE_LENGTH * thickness));
	const count = Math.max(1, Math.min(MOST_HALF_WAVES, wanted));
	const step = width / count;
	const pen = new Pen().move(x, middle);
	for (let index = 0; index < count; index++) {
		const reach = (index % 2 === 0 ? -WAVE_REACH : WAVE_REACH) * thickness;
		const start = x + index * step;
		pen.bend([start + step / 2, middle + reach], [start + step, middle]);
	}
	return pen.path();
}

function drawRule(canvas: SheetCanvas, rule: PlacedRule, { dashes, isWavy }: Rule): void {
	const { x: left, width, middle, thickness, colour } = rule;
	const area = { left, top: middle - thickness / 2, width, height: thickness, isPage: false };
	const paint = { colour, gradient: null };
	if (dashes === undefined && !isWavy) {
		canvas.fill(rectanglePath(left, area.top, width, thickness), paint, area);
		return;
	}
	const path = isWavy ? wavyPath(rule) : straightPath(rule);
	const lengths = dashes?.map((length) => length * thickness) ?? [];
	canvas.stroke(path, paint, area, { width: thickness, dashes: lengths });
}

/** Draws a line, or two with a gap between them as wide as they are thick; wavy ones need more. */
function drawRules(canvas: SheetCanvas, placed: PlacedRule, rule: Rule): void {
	const thickness = placed.thickness * (rule.isHeavy ? HEAVY : 1);
	const apart = rule.isDouble ? thickness * (rule.isWavy ? WAVE_REACH + 1 : 1) : 0;
	for (const side of rule.isDouble ? [-1, 1] : [0]) {
		drawRule(canvas, { ...placed, thickness, middle: placed.middle + side * apart }, rule);
	}
}

/** Draws the lines under and through a piece of text whose baseline is at `baseline`. */
export function drawTextRules(canvas: SheetCanvas, piece: PlacedPiece, baseline: number): void {
	const { x, width, face, format } = piece;
	const { underlineThickness, underlinePosition, xHeight, unitsPerEm } = face.font;
	const ems = (units: number) => (units / unitsPerEm) * format.ruleSize;
	const thickness = ems(Math.max(underlineThickness, unitsPerEm / 20));
	const placed = { x, width, thickness, colour: format.colour };
	if (format.underline !== "none") {
		const colour = format.underlineColour ?? format.colour;
		const middle = baseline - ems(underlinePosition);
		drawRules(canvas, { ...placed, colour, middle }, RULES[format.underline] ?? {});
	}
	if (format.strike !== "noStrike") {
		const middle = baseline - ems(xHeight) / 2;
		drawRules(canvas, { ...placed, middle }, { isDouble: format.strike === "dblStrike" });
	}
}
