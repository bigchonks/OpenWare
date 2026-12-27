import type { Openware } from "@openware/tool-sdk";
import { choosePictures } from "../../model/choose-pictures.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { currentSlide } from "../../model/document.ts";
import { type DrawnFill, type Gradient, readGradient } from "../../model/fill.ts";
import { fillColour } from "../../model/fill-colour.ts";
import { fillEditor } from "../../model/fill-editor.ts";
import {
	type FillTarget,
	fillWithImage,
	fillWithVariation,
	givenPicture,
	givenTexture,
} from "../../model/given-fill.ts";
import { givenGradient } from "../../model/given-gradient.ts";
import { changedLayout, givenLayout, isNoChange } from "../../model/given-layout.ts";
import { givenPattern } from "../../model/given-pattern.ts";
import { type GradientPreset, presetGradient } from "../../model/gradient-settings.ts";
import { type GradientVariation, gradientVariation } from "../../model/gradient-variations.ts";
import { readImageLayout, withImageLayout } from "../../model/image-layout.ts";
import { selectedShapes } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { propertiesOf } from "../../model/read-transform.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { changeShapes, onShapes } from "../../model/shape-command.ts";
import { withFill } from "../../model/shape-fill.ts";
import { findChild, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** What the commands fill. */
const SHAPES: FillTarget = { objects: selectedShapes, withFill };

function setGradient(args: Arguments): void {
	const fillOf = givenGradient(args);
	changeShapes((shape, { fill }) => withFill(shape, fillOf(fill)));
}

// Pictures and textures

/** The picture fill that a shape has of its own, and not from a style or a layout, whose images are not the slide's. */
function ownImage({ source }: DrawnObject): XmlElement | undefined {
	return findChild(propertiesOf(source), "a:blipFill");
}

/** Changes how the images that fill the selected shapes lie. Throws where nothing is to change, or no shape has an image. */
function changeLayouts(args: Arguments): void {
	const change = givenLayout(args);
	const hasImage = selectedShapes().some((object) => ownImage(object) !== undefined);
	if (!hasImage || isNoChange(change)) {
		throw new Error(t("problem.no-picture"));
	}
	changeShapes((shape, object) => {
		const fill = ownImage(object);
		if (fill === undefined) return shape;
		return withFill(shape, withImageLayout(fill, changedLayout(readImageLayout(fill), change)));
	});
}

/** Fills with a picture's file, or without one changes how the picture that fills a shape lies. */
async function fillWithPicture(args: Arguments): Promise<void> {
	if (args.files === undefined) {
		changeLayouts(args);
		return;
	}
	fillWithImage(SHAPES, await givenPicture(args));
}

function setPattern(args: Arguments): void {
	const fillOf = givenPattern(args);
	changeShapes((shape, { fill }) => withFill(shape, fillOf(fill)));
}

export const commands: Commands = {
	"shape.fill-gradient": onShapes((args) => fillWithVariation(SHAPES, args, "variation")),
	"shape.gradient": onShapes(setGradient),
	"shape.fill-picture": onShapes(fillWithPicture),
	"shape.fill-texture": onShapes(async (args) => fillWithImage(SHAPES, await givenTexture(args))),
	"shape.fill-pattern": onShapes(setPattern),
};

// What the interface shows

/** The colours of the current slide, which every preview is drawn in. */
function drawn(gradient: XmlElement): Gradient | null {
	const slide = currentSlide();
	return slide === undefined ? null : readGradient(gradient, slide.colours);
}

/** How a variation of a fill's colour looks, or null while no slide is open. */
export function gradientPreview(
	fill: DrawnFill,
	variation: GradientVariation,
	isDark: boolean,
): Gradient | null {
	return drawn(gradientVariation(fillColour(fill), variation, isDark));
}

export function presetPreview(kind: GradientPreset, accent: number): Gradient | null {
	return drawn(presetGradient(kind, accent));
}

/** The settings of the fill of the first selected shape, as the Format Shape pane shows and changes them. */
export const shapeFill = fillEditor({
	fill: () => selectedShapes()[0]?.fill,
	colours: () => currentSlide()?.colours,
	canTurn: true,
	setGradient: (session, settings) => runCommand(session, "shape.gradient", settings),
	setPicture: (session, settings) => runCommand(session, "shape.fill-picture", settings),
	setPattern: (session, settings) => runCommand(session, "shape.fill-pattern", settings),
});

/** Asks for one picture and gives it to the command that fills with it, with the `settings` that the command needs besides. */
export async function requestFillPicture(
	openware: Openware,
	session: Session,
	command: "shape.fill-picture" | "table.shading" | "design.background-fill",
	settings: Arguments = {},
): Promise<void> {
	const files = await choosePictures(openware, false);
	if (files.length > 0) runCommand(session, command, { ...settings, files });
}
