import type { SlidesColour } from "@openware/tool-sdk/headless";
import { contrastRatio, covered, type Rgb, rgbOf } from "./colour-maths.ts";
import type { DrawnFill } from "./fill.ts";
import type { DrawnObject } from "./objects.ts";
import type { DrawnRun } from "./text.ts";

/** What shows where nothing is drawn. */
const PAPER: Rgb = [1, 1, 1];

/** The least contrast that WCAG 2 asks of text, and of large text, which is easier to read. */
const LEAST = 4.5;
const LEAST_LARGE = 3;
/** From which size in points text is large, and bold text. */
const LARGE = 18;
const LARGE_BOLD = 14;

/** The colour that shows where `colour` lies over another one. */
function over(under: Rgb, { hex, transparency }: SlidesColour): Rgb {
	return covered(under, rgbOf(hex), 1 - transparency / 100);
}

/** The colours that a fill shows over those under it, or null for one such as a picture, whose colours are not known. */
function coloursOf(fill: DrawnFill, under: readonly Rgb[] | null): readonly Rgb[] | null {
	if (fill.kind === "none" || fill.kind === "background") return under;
	const { gradient, pattern } = fill;
	const dots = pattern === null ? [] : [pattern.foreground, pattern.background];
	const given = gradient?.stops.map(({ colour }) => colour) ?? dots;
	const colours = fill.colour === null ? given : [fill.colour];
	if (colours.length === 0) return null;
	const grounds = under ?? [PAPER];
	return colours.flatMap((colour) => grounds.map((ground) => over(ground, colour)));
}

function leastContrast({ size, bold }: DrawnRun): number {
	const isLarge = size >= LARGE || (bold && size >= LARGE_BOLD);
	return isLarge ? LEAST_LARGE : LEAST;
}

/** Whether a run of text is hard to read on one of the colours behind it. */
function isRunFaint(run: DrawnRun, behind: readonly Rgb[]): boolean {
	const { colour, highlight } = run;
	if (run.text.trim() === "") return false;
	return behind.some((ground) => {
		const marked = highlight === null ? ground : over(ground, highlight);
		return contrastRatio(over(marked, colour), marked) < leastContrast(run);
	});
}

/** Whether some text of an object, or of a table's cell, stands out too little from its fill, or else from the slide's background. */
export function isHardToRead({ text, fill }: DrawnObject, background: DrawnFill): boolean {
	const behind = coloursOf(fill, coloursOf(background, [PAPER]));
	if (text === null || behind === null) return false;
	return text.paragraphs.some(({ runs }) => runs.some((run) => isRunFaint(run, behind)));
}
