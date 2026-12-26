import { batch } from "solid-js";
import {
	givenChoice,
	optionalFlag,
	optionalNumberFrom,
	optionalText,
	SLIDE_REACH,
} from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type Crop, cropElement } from "../../model/crop.ts";
import { cropMode, setCropMode } from "../../model/crop-mode.ts";
import { fittedFrame } from "../../model/fit-to-place.ts";
import type { Frame } from "../../model/object-frame.ts";
import { findObject, onlyPicture, selectedPictures } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { ownSize } from "../../model/own-size.ts";
import { type Place, placeOnSlide } from "../../model/place-on-slide.ts";
import { uncropped } from "../../model/plain-picture.ts";
import { propertiesOf } from "../../model/read-transform.ts";
import { LONGEST_SIDE, resizeObjects } from "../../model/resize-objects.ts";
import { GALLERY, galleryShape, type ShapeId, shapeNamed } from "../../model/shape-gallery.ts";
import { centreOf, turnPoint } from "../../model/turn-point.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withChildren,
	type XmlElement,
} from "../../model/xml.ts";
import { wholePicture } from "../../shared/whole-picture.ts";
import { t } from "../../text.ts";
import { cropBetween } from "./logic/crop-between.ts";
import type { Edges } from "./logic/dragged-edges.ts";
import { mirroredCrop } from "./logic/mirrored-crop.ts";

type TextKey = Parameters<typeof t>[0];

/** A cropped picture on the slide: the frame that shows of it, and where all of it would lie, as if neither were turned. */
interface CropPlaces {
	readonly frame: Place;
	readonly picture: Frame;
}

/** The shortest side of a crop frame and of a picture in it, in points. */
const SHORTEST_SIDE = 1;
/** How many times longer than its picture a crop frame may be, so that files can hold the crop. */
const MOST_TIMES = 10_000;

/** Where a picture of the current slide and its crop frame lie. */
function placesOf(object: DrawnObject): CropPlaces {
	const frame = placeOnSlide(object);
	return { frame, picture: wholePicture(frame, mirroredCrop(object.crop, object)) };
}

// Changing a crop

/** Throws when a length is too short or too long. */
function checkLength(label: TextKey, length: number, least: number): void {
	if (length >= least && length <= LONGEST_SIDE) return;
	throw new Error(t("problem.range-points", { name: t(label), least, most: LONGEST_SIDE }));
}

/** Throws when a frame or the picture in it has a side that no picture can have. */
function checkPlaces({ frame, picture }: CropPlaces): void {
	const leastPicture = (side: number) => Math.max(SHORTEST_SIDE, Math.ceil(side / MOST_TIMES));
	checkLength("picture.crop-width", frame.width, SHORTEST_SIDE);
	checkLength("picture.crop-height", frame.height, SHORTEST_SIDE);
	checkLength("picture.width", picture.width, leastPicture(frame.width));
	checkLength("picture.height", picture.height, leastPicture(frame.height));
}

/** Where a frame lies that was made from the parts of one turned about its own centre, so that what it shows stays where it was. */
function turnedFrame(frame: Place, before: Place): Place {
	const centre = turnPoint(centreOf(frame), centreOf(before), before.rotation);
	return { ...frame, left: centre.x - frame.width / 2, top: centre.y - frame.height / 2 };
}

/** A picture's element with another crop. One that cuts nothing off is left out. */
function withCrop(source: XmlElement, crop: Crop): XmlElement {
	const plain = uncropped(source);
	const [fill, cut] = [findChild(plain, "p:blipFill"), cropElement(crop)];
	if (fill === undefined || Object.keys(cut.attributes).length === 0) return plain;
	const parts = childElements(fill);
	const image = parts.filter(({ name }) => name === "a:blip");
	const others = parts.filter(({ name }) => name !== "a:blip");
	return replaceElement(plain, fill, withChildren(fill, [...image, cut, ...others]));
}

/** Gives a picture its crop frame and its place in it, as one change. Throws when they are none that a picture can have. */
function setPlaces(object: DrawnObject, places: CropPlaces): void {
	checkPlaces(places);
	const crop = mirroredCrop(cropBetween(places.frame, places.picture), object);
	const frame = turnedFrame(places.frame, placeOnSlide(object));
	batch(() => {
		resizeObjects(new Map([[object, { ...frame, flipsH: false, flipsV: false }]]));
		// Asked for anew, as the change before made a new one.
		const resized = findObject(object.name);
		if (resized === undefined) return;
		changeObjects([{ object: resized }], (source) => withCrop(source, crop));
	});
}

// Edges

function withMovedEdges({ frame, picture }: CropPlaces, edges: Edges): CropPlaces {
	return {
		frame: {
			...frame,
			left: frame.left + edges.left,
			top: frame.top + edges.top,
			width: frame.width - edges.left - edges.right,
			height: frame.height - edges.top - edges.bottom,
		},
		picture,
	};
}

const EDGE_NAMES = ["left", "top", "right", "bottom"] as const;

/** The edges that a call moves. Throws when it moves none, or one too far. */
function givenEdges(args: Arguments): Edges {
	const given = EDGE_NAMES.map((name) =>
		optionalNumberFrom(args, name, {
			label: name,
			least: -LONGEST_SIDE,
			most: LONGEST_SIDE,
			problem: "problem.range-points",
		}),
	);
	if (given.every((each) => each === undefined)) throw new Error(t("problem.crop"));
	const [left = 0, top = 0, right = 0, bottom = 0] = given;
	return { left, top, right, bottom };
}

// Sizes and positions

/** The settings of the Crop section, each a length in points. */
export interface CropSettings {
	readonly pictureWidth: number;
	readonly pictureHeight: number;
	readonly offsetX: number;
	readonly offsetY: number;
	readonly cropWidth: number;
	readonly cropHeight: number;
	readonly cropLeft: number;
	readonly cropTop: number;
}

export type CropSetting = keyof CropSettings;

const SIDE_RANGE = { least: SHORTEST_SIDE, most: LONGEST_SIDE } as const;

/** What the Crop section calls its settings, and the lengths that each takes. */
export const CROP_FIELDS: Readonly<
	Record<CropSetting, { readonly label: TextKey; readonly least: number; readonly most: number }>
> = {
	pictureWidth: { label: "picture.width", ...SIDE_RANGE },
	pictureHeight: { label: "picture.height", ...SIDE_RANGE },
	offsetX: { label: "picture.offset-x", ...SLIDE_REACH },
	offsetY: { label: "picture.offset-y", ...SLIDE_REACH },
	cropWidth: { label: "picture.crop-width", ...SIDE_RANGE },
	cropHeight: { label: "picture.crop-height", ...SIDE_RANGE },
	cropLeft: { label: "picture.crop-left", ...SLIDE_REACH },
	cropTop: { label: "picture.crop-top", ...SLIDE_REACH },
};

const SETTINGS = Object.keys(CROP_FIELDS) as CropSetting[];

function settingsOf({ frame, picture }: CropPlaces): CropSettings {
	const [middle, centre] = [centreOf(frame), centreOf(picture)];
	return {
		pictureWidth: picture.width,
		pictureHeight: picture.height,
		offsetX: centre.x - middle.x,
		offsetY: centre.y - middle.y,
		cropWidth: frame.width,
		cropHeight: frame.height,
		cropLeft: frame.left,
		cropTop: frame.top,
	};
}

/** What the Crop section reads for the selected picture, or null unless one alone is selected. */
export function cropShown(): CropSettings | null {
	const object = onlyPicture();
	return object === undefined ? null : settingsOf(placesOf(object));
}

/** The settings that a call gives. Throws when it gives none, or one out of its range. */
function givenSettings(args: Arguments): Partial<CropSettings> {
	const given = SETTINGS.flatMap((name) => {
		const { label, least, most } = CROP_FIELDS[name];
		const field = { label: t(label), least, most, problem: "problem.range-points" } as const;
		const value = optionalNumberFrom(args, name, field);
		return value === undefined ? [] : [[name, value] as const];
	});
	if (given.length === 0) throw new Error(t("problem.crop"));
	return Object.fromEntries(given);
}

/** Gives a crop frame another size, its left and top edges and its picture staying, then the picture another size about its centre, or another offset. */
function withSizes(places: CropPlaces, given: Partial<CropSettings>): CropPlaces {
	const { frame: before, picture } = places;
	const { cropWidth = before.width, cropHeight = before.height } = given;
	const frame = { ...before, width: cropWidth, height: cropHeight };
	const shown = settingsOf({ frame, picture });
	const { pictureWidth, pictureHeight, offsetX, offsetY } = { ...shown, ...given };
	const middle = centreOf(frame);
	return {
		frame,
		picture: {
			left: middle.x + offsetX - pictureWidth / 2,
			top: middle.y + offsetY - pictureHeight / 2,
			width: pictureWidth,
			height: pictureHeight,
		},
	};
}

/** Moves a crop frame and the picture in it together, so that the frame has the position given once it is turned. */
function atPosition(
	{ frame, picture }: CropPlaces,
	before: Place,
	{ cropLeft, cropTop }: Partial<CropSettings>,
): CropPlaces {
	const { left, top } = turnedFrame(frame, before);
	const across = cropLeft === undefined ? 0 : cropLeft - left;
	const down = cropTop === undefined ? 0 : cropTop - top;
	const back = turnPoint({ x: across, y: down }, { x: 0, y: 0 }, -before.rotation);
	const moved = <Box extends Frame>(box: Box): Box => ({
		...box,
		left: box.left + back.x,
		top: box.top + back.y,
	});
	return { frame: moved(frame), picture: moved(picture) };
}

/** A picture's places once the Crop section's settings are changed. */
function withSettings(places: CropPlaces, given: Partial<CropSettings>): CropPlaces {
	return atPosition(withSizes(places, given), places.frame, given);
}

// What a drag in crop mode does

/** A change of the crop that letting go of the pointer would make, as the command that makes it. */
export type CropChange =
	| { readonly command: "picture.crop"; readonly args: Edges }
	| {
			readonly command: "picture.crop-position";
			readonly args: Pick<CropSettings, "offsetX" | "offsetY">;
	  };

/** What crop mode shows of a picture: where its frame lies on the slide, and how the image in it is cropped. */
export interface CropView {
	readonly frame: Place;
	readonly crop: Crop;
}

/** How a picture is cropped, once `change` is made to it if there is one. */
export function cropView(object: DrawnObject, change: CropChange | null): CropView {
	const before = placesOf(object);
	if (change === null) return { frame: before.frame, crop: object.crop };
	const { frame, picture } =
		change.command === "picture.crop"
			? withMovedEdges(before, change.args)
			: withSettings(before, change.args);
	const crop = mirroredCrop(cropBetween(frame, picture), object);
	return { frame: turnedFrame(frame, before.frame), crop };
}

// Shapes and proportions

/** The shapes that Crop to Shape offers, by category: those that hold something, so no lines. A text box is a rectangle too. */
export const CROP_SHAPES = GALLERY.filter(({ name }) => name !== "lines").map(
	({ name, shapes }) => ({ name, shapes: shapes.filter((id) => !galleryShape(id).isTextBox) }),
);

/** The shape that the `shape` argument names. Throws when Crop to Shape does not offer it. */
function givenShape(args: Arguments): ShapeId {
	const name = optionalText(args, "shape");
	if (name === undefined) throw new Error(t("problem.text", { name: "shape" }));
	const id = shapeNamed(name);
	if (id !== undefined && CROP_SHAPES.some(({ shapes }) => shapes.includes(id))) return id;
	throw new Error(t("problem.no-shape", { name }));
}

/** A picture's element with the outline of a preset shape in place of its own. */
function withOutline(source: XmlElement, preset: string): XmlElement {
	const properties = propertiesOf(source);
	if (properties === undefined) return source;
	const outline = element("a:prstGeom", { prst: preset }, [element("a:avLst")]);
	const isOutline = ({ name }: XmlElement) => name === "a:prstGeom" || name === "a:custGeom";
	const parts = childElements(properties).filter((part) => !isOutline(part));
	const place = parts.filter(({ name }) => name === "a:xfrm");
	const others = parts.filter(({ name }) => name !== "a:xfrm");
	return replaceElement(
		source,
		properties,
		withChildren(properties, [...place, outline, ...others]),
	);
}

function cropToShape(args: Arguments): void {
	const { preset } = galleryShape(givenShape(args));
	const items = selectedPictures().map((object) => ({ object }));
	changeObjects(items, (source) => withOutline(source, preset));
}

/** The proportions that Aspect Ratio offers, by the way they lie. */
export const RATIOS = {
	square: ["1:1"],
	portrait: ["2:3", "3:4", "3:5", "4:5"],
	landscape: ["3:2", "4:3", "5:3", "5:4", "16:9", "16:10"],
} as const;

/** Crops a picture to the largest part of its frame with other proportions, and goes on in crop mode. */
function cropToRatio(object: DrawnObject, args: Arguments): void {
	const ratio = givenChoice(args, "ratio", Object.values(RATIOS).flat());
	const [width = 1, height = 1] = ratio.split(":").map(Number);
	const { frame, picture } = placesOf(object);
	batch(() => {
		setPlaces(object, { frame: { ...frame, ...fittedFrame({ width, height }, frame) }, picture });
		setCropMode(true);
	});
}

/** Scales a picture in its crop frame, in its image's own proportions, until it fits in the frame or covers it. */
function scaleInFrame(object: DrawnObject, chooseScale: typeof Math.min): void {
	const { frame, picture } = placesOf(object);
	const size = ownSize(object) ?? picture;
	setPlaces(object, { frame, picture: fittedFrame(size, frame, chooseScale) });
}

// Commands

/** A command that crops the selected picture, and so is disabled unless one alone is selected. */
function onPicture(run: (object: DrawnObject, args: Arguments) => void): Command {
	return {
		run(args) {
			const object = onlyPicture();
			if (object !== undefined) run(object, args);
		},
		disabled: () => onlyPicture() === undefined,
	};
}

export const commands: Commands = {
	"picture.crop-mode": onPicture((_, args) => setCropMode(optionalFlag(args, "on") ?? !cropMode())),
	"picture.crop": onPicture((object, args) =>
		setPlaces(object, withMovedEdges(placesOf(object), givenEdges(args))),
	),
	"picture.crop-to-shape": { run: cropToShape, disabled: () => selectedPictures().length === 0 },
	"picture.aspect-ratio": onPicture(cropToRatio),
	"picture.crop-fill": onPicture((object) => scaleInFrame(object, Math.max)),
	"picture.crop-fit": onPicture((object) => scaleInFrame(object, Math.min)),
	"picture.crop-position": {
		...onPicture((object, args) =>
			setPlaces(object, withSettings(placesOf(object), givenSettings(args))),
		),
		dialog: (typed) => ({ ...cropShown(), ...typed }),
	},
};
