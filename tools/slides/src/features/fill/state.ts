import type { SlidesColour, SlidesFill } from "@openware/tool-sdk/headless";
import { finiteNumber, optionalText, transparencyOf } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import { colourAt } from "../../model/colour-at.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentSlide, presentation } from "../../model/document.ts";
import { hexColour, namedColour } from "../../model/named-colour.ts";
import { selectedShapes } from "../../model/object-selection.ts";
import { noteRecentColour } from "../../model/recent-colours.ts";
import { withBackgroundFill, withFill } from "../../model/shape-fill.ts";
import type { Point } from "../../model/turn-point.ts";
import { element, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

/** A command that fills the selected shapes, and so is disabled while there are none. */
function onShapes(run: Command["run"]): Command {
	return { run, disabled: () => selectedShapes().length === 0 };
}

function changeShapes(change: (shape: XmlElement) => XmlElement): void {
	const items = selectedShapes().map((object) => ({ object }));
	changeObjects(items, change);
}

/** Fills the selected shapes with the colour that commands call `name`. */
function fillWith(name: string, transparency: number): void {
	const colour = namedColour(name, transparency);
	if (colour === undefined) throw new Error(t("problem.colour", { name }));
	const hex = hexColour(name);
	if (hex !== undefined) noteRecentColour(hex);
	const fill = element("a:solidFill", {}, [colour]);
	changeShapes((shape) => withFill(shape, fill));
}

function fillWithColour(args: Arguments): void {
	const transparency = transparencyOf(args);
	fillWith(optionalText(args, "colour") ?? "", transparency);
}

/** The point of the slide that `x` and `y` give. Throws when it is not on the slide. */
function pointOnSlide(args: Arguments): Point {
	const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
	const coordinate = (name: "x" | "y", most: number) => {
		const value = finiteNumber(args, name);
		if (value >= 0 && value <= most) return value;
		throw new Error(t("problem.range-points", { name, least: 0, most }));
	};
	return { x: coordinate("x", width), y: coordinate("y", height) };
}

function fillFromSlide(args: Arguments): void {
	const point = pointOnSlide(args);
	const slide = currentSlide();
	const colour = slide === undefined ? null : colourAt(slide, point);
	if (colour === null) throw new Error(t("problem.colour-picture"));
	fillWith(colour, 0);
}

/** The fill the selected shapes have in common. */
interface ShownFill {
	/** Its kind, or undefined where the shapes differ or none is selected. */
	readonly kind: SlidesFill["kind"] | undefined;
	/** The first shape's colour, or null when it has no one colour. */
	readonly colour: SlidesColour | null;
}

/** What the Format Shape pane and the Colours dialog show of the selected shapes' fill. */
export function fillShown(): ShownFill {
	const fills = selectedShapes().map((object) => object.fill);
	return { kind: commonValue(fills.map((fill) => fill.kind)), colour: fills[0]?.colour ?? null };
}

export const commands: Commands = {
	"shape.fill": onShapes(fillWithColour),
	"shape.no-fill": onShapes(() => changeShapes((shape) => withFill(shape, element("a:noFill")))),
	"shape.fill-eyedropper": onShapes(fillFromSlide),
	"shape.fill-background": onShapes(() => changeShapes(withBackgroundFill)),
};
