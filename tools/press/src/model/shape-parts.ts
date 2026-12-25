import { arrowedLine } from "./arrowed-line.ts";
import { hexOf, rgbOf } from "./colour-maths.ts";
import type { Drawing } from "./drawing.ts";
import type { DrawnColour } from "./drawing-colour.ts";
import type { DrawnFill } from "./fill.ts";
import { pathData } from "./outline-path.ts";
import { presetOutline } from "./preset-outline.ts";

/** What paints a part of a shape: a gradient, a colour or nothing. */
export type PartPaint = Pick<DrawnFill, "gradient" | "colour">;

/** A part of a shape as it is drawn: its SVG path, with M, L, C and Z alone, and what paints it. */
export interface ShapePart {
	readonly path: string;
	readonly fill: PartPaint;
	readonly line: PartPaint;
	/** The arrows at its ends, each filled as the line is painted or drawn as a line. */
	readonly heads: readonly { readonly path: string; readonly isFilled: boolean }[];
}

const NOTHING: PartPaint = { gradient: null, colour: null };

function brighter(colour: DrawnColour, brightness: number): DrawnColour {
	const [red, green, blue] = rgbOf(colour.hex);
	return { ...colour, hex: hexOf([red * brightness, green * brightness, blue * brightness]) };
}

/** A fill as the lighter and darker sides of a shape have it. */
function shaded({ gradient, colour }: PartPaint, brightness: number): PartPaint {
	if (brightness === 1) return { gradient, colour };
	const stops = gradient?.stops.map((stop) => ({
		...stop,
		colour: brighter(stop.colour, brightness),
	}));
	return {
		gradient: gradient && { ...gradient, stops: stops ?? [] },
		colour: colour && brighter(colour, brightness),
	};
}

/** The parts of an object's shape, back to front, from its frame's top-left corner. */
export function shapeParts(
	drawing: Pick<Drawing, "geometry" | "adjustments" | "width" | "height" | "fill" | "line">,
): ShapePart[] {
	const { geometry, fill, line } = drawing;
	return presetOutline({ ...drawing, preset: geometry }).map((part) => {
		const isDrawn = part.isStroked && line.kind !== "none";
		const { path, heads } = isDrawn ? arrowedLine(part.path, line) : { path: part.path, heads: [] };
		return {
			path: pathData(path),
			fill: part.isFilled ? shaded(fill, part.brightness) : NOTHING,
			line: isDrawn ? line : NOTHING,
			heads: heads.map((head) => ({ ...head, path: pathData(head.path) })),
		};
	});
}
