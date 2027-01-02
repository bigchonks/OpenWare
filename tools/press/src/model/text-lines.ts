import type { BorderStroke } from "./border-strokes.ts";
import { placing, type Segment } from "./lines.ts";

/** What the lines under and through a piece of text are placed by. */
type LinedText = Pick<Segment, "look" | "left" | "width" | "text" | "advances" | "isRightToLeft">;

/** Where lines stand from the baseline and how thick they are, in sizes of the text. */
const UNDER = 0.12;
const THROUGH = -0.27;
const THICKNESS = 0.055;
/** How much thicker the lines of bold text and the heavy ones are. */
const BOLD = 1.5;
const HEAVY = 2;

/** How far a wave goes across for each time it turns, and up and down, in sizes of the text. */
const TURN = 0.12;
const MOST_TURNS = 2000;

/** The dashes and gaps of the underlines that are not solid, in their thickness. */
const DASHES: Readonly<Record<string, readonly number[]>> = {
	dotted: [1, 1.5],
	dottedHeavy: [1, 1.5],
	dash: [4, 2.5],
	dashedHeavy: [4, 2.5],
	dashLong: [8, 3],
	dashLongHeavy: [8, 3],
	dotDash: [4, 2, 1, 2],
	dashDotHeavy: [4, 2, 1, 2],
	dotDotDash: [4, 2, 1, 2, 1, 2],
	dashDotDotHeavy: [4, 2, 1, 2, 1, 2],
};

const WAVES = new Set(["wave", "wavyHeavy", "wavyDouble"]);
const DOUBLES = new Set(["double", "wavyDouble"]);

/** A part of a line of text, from one place across to another. */
type Stretch = readonly [from: number, to: number];

/** The words of a text without the spaces between them, each from its start to its end. */
function wordStretches({ text, advances, left, width, isRightToLeft }: LinedText): Stretch[] {
	const placeOf = (offset: number) => {
		const passed = advances.slice(0, offset).reduce((total, advance) => total + advance, 0);
		return isRightToLeft ? left + width - passed : left + passed;
	};
	return [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => {
		const [from, to] = [placeOf(index), placeOf(index + word.length)];
		return [Math.min(from, to), Math.max(from, to)];
	});
}

/** A wave whose turns are counted from the edge of the column, so that it goes on from one piece of text to the next. */
function wavePath([from, to]: Stretch, top: number, size: number): string {
	const step = Math.max(1, size * TURN);
	const first = Math.floor(from / step) + 1;
	const count = Math.min(MOST_TURNS, Math.max(0, Math.ceil(to / step) - first));
	const turns = Array.from({ length: count }, (_, at) => (first + at) * step);
	const depthAt = (across: number) => {
		const phase = Math.abs(across / step) % 2;
		return ((phase > 1 ? 2 - phase : phase) * step) / 2;
	};
	const points = [from, ...turns, to].map((across) => `${across} ${top + depthAt(across)}`);
	return `M${points.join("L")}`;
}

function levelPath([from, to]: Stretch, top: number): string {
	return `M${from} ${top}L${to} ${top}`;
}

/** The places of a line, or of the two of a double one, around the place it is asked for. */
function placesOf(middle: number, isDouble: boolean, apart: number): number[] {
	return isDouble ? [middle - apart, middle + apart] : [middle];
}

function underlines(text: LinedText, baseline: number, thin: number): BorderStroke[] {
	const { look, left, width: length } = text;
	const { underline } = look;
	const { size } = placing(look);
	if (underline === "none") return [];
	const isHeavy = underline === "thick" || underline.endsWith("Heavy");
	const isWave = WAVES.has(underline);
	const width = isHeavy ? thin * HEAVY : thin;
	const stretches: Stretch[] =
		underline === "words" ? wordStretches(text) : [[left, left + length]];
	const apart = isWave ? Math.max(1, size * TURN) / 2 : thin;
	const places = placesOf(baseline + size * UNDER, DOUBLES.has(underline), apart);
	const dashes = (DASHES[underline] ?? []).map((part) => part * width);
	const colour = (look.underlineColour ?? look.colour).hex;
	return stretches.flatMap((stretch) =>
		places.map((top) => ({
			path: isWave ? wavePath(stretch, top, size) : levelPath(stretch, top),
			...{ width, dashes, colour },
		})),
	);
}

/** The lines that are drawn under and through a piece of text of a line, whose baseline is given with it. */
export function textLines(text: LinedText, baseline: number): BorderStroke[] {
	const { look, left, width: length } = text;
	const { size } = placing(look);
	const width = size * THICKNESS * (look.bold ? BOLD : 1);
	const under = underlines(text, baseline, width);
	if (look.strike === "none") return under;
	const places = placesOf(baseline + size * THROUGH, look.strike === "double", width);
	const through = places.map((top) => ({
		path: levelPath([left, left + length], top),
		...{ width, dashes: [], colour: look.colour.hex },
	}));
	return [...under, ...through];
}
