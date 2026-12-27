import { ACTION_BUTTONS } from "./action-outlines.ts";
import { BLOCK_ARROWS } from "./arrow-outlines.ts";
import { BASIC_SHAPES } from "./basic-outlines.ts";
import { CALLOUTS } from "./callout-outlines.ts";
import { RECTANGLES } from "./corner-outlines.ts";
import { customOutline } from "./custom-outline.ts";
import { EQUATION_SHAPES } from "./equation-outlines.ts";
import { FLOWCHART_SHAPES } from "./flowchart-outlines.ts";
import { LINES } from "./line-outlines.ts";
import type { OutlinePart, ShapeBox, ShapeDrawing } from "./shape-outline.ts";
import { STARS } from "./star-outlines.ts";
import type { XmlElement } from "./xml.ts";

const DRAWINGS = {
	...LINES,
	...RECTANGLES,
	...BASIC_SHAPES,
	...BLOCK_ARROWS,
	...EQUATION_SHAPES,
	...FLOWCHART_SHAPES,
	...STARS,
	...CALLOUTS,
	...ACTION_BUTTONS,
};

/** The name in a:prstGeom of a shape that Slides draws. */
export type Preset = keyof typeof DRAWINGS;

export interface PresetShape {
	/** The a:custGeom of a shape that is none of the presets. */
	readonly custom?: XmlElement | undefined;
	/** Its preset geometry's name, such as roundRect. */
	readonly preset: string;
	/** Its adjustments by name, as a:avLst holds them. */
	readonly adjustments: Readonly<Record<string, number>>;
	readonly width: number;
	readonly height: number;
}

/** What an adjustment's units are of a whole share, and of a degree. */
export const UNITS = { share: 100_000, angle: 60_000 };

/** A side as long as drawing takes, which a side of no length would leave without a scale. */
const LEAST_SIDE = 0.001;

/** What a preset shape is drawn in. */
export function boxOf({ adjustments, width, height }: PresetShape): ShapeBox {
	const [w, h] = [Math.max(width, LEAST_SIDE), Math.max(height, LEAST_SIDE)];
	const value = (name: string, usual: number, unit: number) =>
		Object.hasOwn(adjustments, name) ? (adjustments[name] ?? 0) / unit : usual;
	return {
		w,
		h,
		s: Math.min(w, h),
		share: (name, usual, most = 1) => Math.max(0, Math.min(most, value(name, usual, UNITS.share))),
		offset: (name, usual) => value(name, usual, UNITS.share),
		angle: (name, usual) => value(name, usual, UNITS.angle),
	};
}

function isPreset(name: string): name is Preset {
	return Object.hasOwn(DRAWINGS, name);
}

/** The parts of a preset or custom shape, back to front, from its frame's top-left corner; a preset that Slides does not know is its frame. */
export function presetOutline(shape: PresetShape): readonly OutlinePart[] {
	if (shape.custom !== undefined) return customOutline(shape.custom, shape);
	const draw: ShapeDrawing = isPreset(shape.preset) ? DRAWINGS[shape.preset] : RECTANGLES.rect;
	return draw(boxOf(shape));
}
