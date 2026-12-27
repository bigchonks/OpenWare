import { createSignal } from "solid-js";
import {
	choice,
	givenChoice,
	givenText,
	optionalFlag,
	optionalNumberFrom,
	slideCoordinate,
} from "../../model/arguments.ts";
import { changePictures, onPictures, previewWith } from "../../model/change-pictures.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { objectSelection } from "../../model/document.ts";
import { givenColour } from "../../model/given-colour.ts";
import {
	ADJUSTMENT_RANGES,
	type AdjustmentRange,
	withClearColour,
	withCorrections,
	withRecolour,
} from "../../model/image-adjustments.ts";
import { withTransparency } from "../../model/image-layout.ts";
import { onlyPicture, selectedPictures } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { withOriginalImage } from "../../model/original-image.ts";
import { picturePixels } from "../../model/picture-pixels.ts";
import { placeOnSlide } from "../../model/place-on-slide.ts";
import { darkVariation, RECOLOURS, recolourName } from "../../model/recolour.ts";
import { storedImage } from "../../model/stored-image.ts";
import {
	closeTaskPane,
	openTaskPane,
	type PaneSectionName,
	taskPane,
} from "../../model/task-pane.ts";
import type { Point } from "../../model/turn-point.ts";
import { findChild, replaceElement, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { colourOfPixel } from "./logic/colour-of-pixel.ts";
import { shareOfImage } from "./logic/share-of-image.ts";

type TextKey = Parameters<typeof t>[0];

export type AdjustmentName = keyof typeof ADJUSTMENT_RANGES;

/** The sections of the Format Picture pane that adjust the image. */
export type AdjustmentSectionName = Extract<
	PaneSectionName,
	"picture-corrections" | "picture-colour" | "picture-transparency"
>;

/** A setting of the image as the pane shows it. */
interface AdjustmentField extends AdjustmentRange {
	readonly name: AdjustmentName;
	readonly label: TextKey;
	readonly unit: "percent" | "kelvin";
	/** What one press of the field's arrows adds. */
	readonly step: number;
}

function percentField(name: AdjustmentName, label: TextKey): AdjustmentField {
	return { name, label, ...ADJUSTMENT_RANGES[name], unit: "percent", step: 1 };
}

const TEMPERATURE: AdjustmentField = {
	name: "temperature",
	label: "picture.temperature",
	...ADJUSTMENT_RANGES.temperature,
	unit: "kelvin",
	step: 100,
};

/** The sections' titles and settings, each with the command that changes them. */
export const ADJUSTMENT_SECTIONS: Readonly<
	Record<
		AdjustmentSectionName,
		{
			readonly title: TextKey;
			readonly command: string;
			readonly fields: readonly AdjustmentField[];
		}
	>
> = {
	"picture-corrections": {
		title: "picture.corrections-section",
		command: "picture.corrections",
		fields: [
			percentField("sharpness", "picture.sharpness"),
			percentField("brightness", "picture.brightness"),
			percentField("contrast", "picture.contrast"),
		],
	},
	"picture-colour": {
		title: "picture.colour-section",
		command: "picture.colour",
		fields: [percentField("saturation", "picture.saturation"), TEMPERATURE],
	},
	"picture-transparency": {
		title: "picture.transparency-section",
		command: "picture.transparency",
		fields: [percentField("transparency", "picture.transparency")],
	},
};

/** The values that the menus and the pane's galleries offer. */
export const PRESET_VALUES = {
	sharpness: [-50, -25, 0, 25, 50],
	brightness: [-40, -20, 0, 20, 40],
	contrast: [-40, -20, 0, 20, 40],
	saturation: [0, 33, 66, 100, 200, 300, 400],
	temperature: [4700, 5300, 5900, 6500, 7200, 7800, 8800, 10_000, 11_200],
	transparency: [0, 15, 30, 50, 65, 80, 95],
} as const satisfies Readonly<Record<AdjustmentName, readonly number[]>>;

type Adjustments = Partial<Record<AdjustmentName, number>>;

// What the selected pictures have

/** The picture that was selected first, or undefined while none is selected. */
function firstPicture(): DrawnObject | undefined {
	const pictures = new Map(selectedPictures().map((each) => [each.name, each]));
	const [name = ""] = [...objectSelection().names].filter((each) => pictures.has(each));
	return pictures.get(name);
}

/** The settings of the picture selected first, or null while none is selected. */
export function adjustmentsShown(): Readonly<Record<AdjustmentName, number>> | null {
	return firstPicture()?.imageAdjustments ?? null;
}

/** The name of the gallery's recolour that the picture selected first has, or undefined where it has another. */
export function recolourShown(): string | undefined {
	return recolourName(findChild(firstPicture()?.source, "p:blipFill/a:blip"));
}

// Changing the image

/** A picture's element with its a:blip changed. */
function withBlip(picture: XmlElement, change: (blip: XmlElement) => XmlElement): XmlElement {
	const blip = findChild(picture, "p:blipFill/a:blip");
	return blip === undefined ? picture : replaceElement(picture, blip, change(blip));
}

/** A picture's element with some of its settings changed. */
function adjusted(picture: XmlElement, { transparency, ...corrections }: Adjustments): XmlElement {
	const isCorrected = Object.keys(corrections).length > 0;
	const image = isCorrected
		? withBlip(withOriginalImage(picture), (blip) => withCorrections(blip, corrections))
		: picture;
	if (transparency === undefined) return image;
	return withBlip(image, (blip) => withTransparency(blip, transparency));
}

/** The settings of a section that a call gives. Throws when it gives none, or one out of its range. */
function givenAdjustments(args: Arguments, section: AdjustmentSectionName): Adjustments {
	const given = ADJUSTMENT_SECTIONS[section].fields.flatMap(({ name, label, least, most }) => {
		const field = { label: t(label), least, most, problem: "problem.range" } as const;
		const value = optionalNumberFrom(args, name, field);
		return value === undefined ? [] : [[name, value] as const];
	});
	if (given.length === 0) throw new Error(t("problem.picture-adjustment"));
	return Object.fromEntries(given);
}

/** Makes what changes the settings of a section in each selected picture. */
function adjustIn(section: AdjustmentSectionName): (args: Arguments) => void {
	return (args) => {
		const given = givenAdjustments(args, section);
		changePictures(({ source }) => adjusted(source, given));
	};
}

/** The first selected picture with some of its settings changed. */
export function adjustmentPreview(given: Adjustments): DrawnObject | undefined {
	return previewWith(({ source }) => adjusted(source, given));
}

// Recolouring

const MORE_VARIATIONS = "More Variations";
const RECOLOUR_NAMES = [...RECOLOURS.flat().map(({ name }) => name), MORE_VARIATIONS];

/** The element of the recolour that a call gives, or null for none. */
function givenRecolour(args: Arguments): XmlElement | null {
	const name = givenChoice(args, "recolour", RECOLOUR_NAMES);
	if (name === MORE_VARIATIONS) return darkVariation(givenColour(givenText(args, "colour"), 0));
	return RECOLOURS.flat().find((each) => each.name === name)?.element ?? null;
}

function recolour(args: Arguments): void {
	const element = givenRecolour(args);
	changePictures(({ source }) => withBlip(source, (blip) => withRecolour(blip, element)));
}

/** The first selected picture with a recolour of the gallery. */
export function recolourPreview(element: XmlElement | null): DrawnObject | undefined {
	return previewWith(({ source }) => withBlip(source, (blip) => withRecolour(blip, element)));
}

// Making a colour transparent

/** The colour of a picture's own pixel under a point of the slide. Rejects where the point is outside of the picture, or the picture cannot be read. */
async function colourUnder(picture: DrawnObject, point: Point): Promise<string> {
	const share = shareOfImage({ ...picture, ...placeOnSlide(picture) }, point);
	if (share === null) throw new Error(t("problem.outside-picture"));
	const image = picture.image === null ? undefined : storedImage(picture.image);
	const pixels = image && (await picturePixels(image.bytes));
	if (pixels === undefined) throw new Error(t("problem.picture-pixels"));
	return colourOfPixel(pixels, share);
}

async function setTransparentColour(args: Arguments): Promise<void> {
	const point = { x: slideCoordinate(args, "x"), y: slideCoordinate(args, "y") };
	const picture = onlyPicture();
	if (picture === undefined) return;
	const colour = await colourUnder(picture, point);
	// The picture may have changed, or another be selected, while its file was read.
	if (onlyPicture()?.source !== picture.source) return;
	changePictures(({ source }) => withBlip(source, (blip) => withClearColour(blip, colour)));
}

/** Whether a click on the selected picture is to choose the colour that becomes transparent. */
const [isPickingColour, setPickingColour] = createSignal(false);

export { isPickingColour, setPickingColour };

// The pane

/** The section at which the pane opens for each of its tabs, by the names that commands take. */
const TABS = {
	"Fill & Line": "fill",
	Effects: "shadow",
	"Size & Properties": "size",
	Picture: "picture-corrections",
} as const satisfies Readonly<Record<string, PaneSectionName>>;

const TAB_NAMES = Object.keys(TABS) as (keyof typeof TABS)[];

function showPane(args: Arguments): void {
	const isOpen = taskPane() === "format-shape";
	const opens = optionalFlag(args, "on") ?? !isOpen;
	const tab = choice(args, "tab", { choices: TAB_NAMES, usual: "Picture" });
	if (opens) openTaskPane("format-shape", TABS[tab]);
	else if (isOpen) closeTaskPane();
}

export const commands: Commands = {
	"picture.format-pane": onPictures(showPane),
	"picture.corrections": onPictures(adjustIn("picture-corrections")),
	"picture.colour": onPictures(adjustIn("picture-colour")),
	"picture.recolour": onPictures(recolour),
	"picture.set-transparent-colour": {
		run: setTransparentColour,
		disabled: () => onlyPicture() === undefined,
	},
	"picture.transparency": onPictures(adjustIn("picture-transparency")),
};
