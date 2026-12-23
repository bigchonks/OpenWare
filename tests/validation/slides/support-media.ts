import { expect } from "vitest";
import type {
	HeadlessFile,
	SlideObject,
	SlidesMedia,
	SlidesPicture,
	SlidesPoint,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { decodePng, type ImageInfo, imageInfo } from "../../harness/office/pictures.ts";
import type { Random } from "../../harness/seed.ts";
import {
	descendants,
	find,
	type Pptx,
	type PptxShape,
	type PptxSlide,
	png,
	type Slides,
	shapeNamed,
	word,
	type XmlElement,
} from "./support.ts";

export { expectDialog } from "../../harness/office/dialog.ts";
export { mathText } from "../../harness/office/maths.ts";
export {
	decodePng,
	type ImageInfo,
	imageInfo,
	type PngPixels,
	sameBytes,
} from "../../harness/office/pictures.ts";

// What part D's tests (pictures, audio, video, ink and equations) share: pictures, sounds and
// files made for the run, the frames Slides gives pictures, and what a saved presentation holds of
// them: each picture's image, its crop and effects, media timing, ink parts and equations.

/** Points per pixel: a picture without a resolution of its own comes in at 96 dpi, as the made ones are. */
export const POINTS_PER_PIXEL = 0.75;

/** The slide size of blank.pptx and deck.pptx, 16:9. */
export const SLIDE = { width: 960, height: 540 } as const;

/** "About" for a play position or time in seconds: 0.05 s, a little more than a frame of clip.mp4's 25 fps. */
export const TIME = 0.05;

/** A frame in points, as SlideObject and PptxShape have one. */
export interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** A frame of `width` x `height` points centred on the slide. */
function centred(width: number, height: number): Frame {
	return { left: (SLIDE.width - width) / 2, top: (SLIDE.height - height) / 2, width, height };
}

/** The frame Insert > Pictures gives a picture of `width` x `height` px at 96 dpi: its size, scaled down to fit a slide it is larger than, centred. */
export function insertedFrame(width: number, height: number): Frame {
	const [w, h] = [width * POINTS_PER_PIXEL, height * POINTS_PER_PIXEL];
	const scale = Math.min(1, SLIDE.width / w, SLIDE.height / h);
	return centred(w * scale, h * scale);
}

/** The largest frame of the aspect `width` / `height` that fits inside `frame`, centred on it. */
export function fittedIn(aspect: number, frame: Frame): Frame {
	const width = Math.min(frame.width, frame.height * aspect);
	const height = width / aspect;
	return {
		left: frame.left + (frame.width - width) / 2,
		top: frame.top + (frame.height - height) / 2,
		width,
		height,
	};
}

/** A picture as large as the slide allows, centred: Photo Album's Fit to slide. */
export function slideFilling(width: number, height: number): Frame {
	return fittedIn(width / height, centred(SLIDE.width, SLIDE.height));
}

// Values and files made for the run

/** A number of whole hundredths from `min` to `max`, such as seconds, drawn from `values`. */
export function hundredths(values: Random, min: number, max: number): number {
	return values.int(Math.round(min * 100), Math.round(max * 100)) / 100;
}

/** A colour drawn from `values` as #RRGGBB, unlike those of `taken`. */
export function colour(values: Random, taken: readonly string[] = []): string {
	for (;;) {
		const made = `#${values.int(0, 0xffffff).toString(16).padStart(6, "0").toUpperCase()}`;
		if (!taken.includes(made)) return made;
	}
}

/** A PNG picture made for the run, as photo.png is made: its left half one colour and its right half another. */
export interface MadePicture {
	readonly file: HeadlessFile;
	/** The file's name without its extension. */
	readonly stem: string;
	/** Its size in pixels, both even. */
	readonly width: number;
	readonly height: number;
	/** The colours of its left and right halves, #RRGGBB. */
	readonly left: string;
	readonly right: string;
	/** The frame Insert > Pictures gives it on a 960 x 540 slide. */
	readonly frame: Frame;
}

/**
 * A picture drawn from `values`, 160 to 800 by 120 to 600 px at 96 dpi, so smaller than the slide;
 * `landscape` makes it at least a fifth wider than it is high. Named after a made-up word unlike `taken`.
 */
export function makePicture(
	values: Random,
	options: { readonly landscape?: boolean; readonly taken?: readonly string[] } = {},
): MadePicture {
	const width = values.int(40, 200) * 4;
	const highest = options.landscape ? Math.floor(width / 1.2 / 4) : 150;
	const height = values.int(30, Math.max(30, highest)) * 4;
	const left = colour(values);
	const right = colour(values, [left]);
	const stem = word(values, options.taken).toLowerCase();
	const bytes = png(width, height, (x) => (x < width / 2 ? left : right));
	const frame = insertedFrame(width, height);
	return { file: { name: `${stem}.png`, bytes }, stem, width, height, left, right, frame };
}

/** An SVG picture made for the run, as logo.svg is made: one rectangle filling it. */
export interface MadeSvg {
	readonly file: HeadlessFile;
	readonly stem: string;
	/** Its width and height in CSS pixels. */
	readonly width: number;
	readonly height: number;
	readonly colour: string;
	readonly frame: Frame;
}

/** An SVG picture drawn from `values`, 80 to 600 by 40 to 400 px, named after a word unlike `taken`. */
export function makeSvg(values: Random, taken: readonly string[] = []): MadeSvg {
	const [width, height] = [values.int(20, 150) * 4, values.int(10, 100) * 4];
	const fill = colour(values);
	const stem = word(values, taken).toLowerCase();
	const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>\n`;
	const file = { name: `${stem}.svg`, bytes: new TextEncoder().encode(text) };
	return { file, stem, width, height, colour: fill, frame: insertedFrame(width, height) };
}

/** A sound made for the run, as tone.wav is made: mono, 44,100 Hz, 16-bit, a 440 Hz sine at amplitude 0.5. */
export interface MadeSound {
	readonly file: HeadlessFile;
	readonly stem: string;
	/** Its length in seconds, in whole hundredths. */
	readonly seconds: number;
}

const RATE = 44_100;

/** A sound `min` to `max` seconds long drawn from `values`, named after a word unlike `taken`. */
export function makeSound(
	values: Random,
	min = 0.8,
	max = 1.6,
	taken: readonly string[] = [],
): MadeSound {
	const seconds = hundredths(values, min, max);
	const frames = Math.round(seconds * RATE);
	const bytes = new Uint8Array(44 + frames * 2);
	const view = new DataView(bytes.buffer);
	const ascii = (at: number, text: string) => bytes.set(new TextEncoder().encode(text), at);
	ascii(0, "RIFF");
	view.setUint32(4, 36 + frames * 2, true);
	ascii(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, RATE, true);
	view.setUint32(28, RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	ascii(36, "data");
	view.setUint32(40, frames * 2, true);
	for (let frame = 0; frame < frames; frame++) {
		const sample = 0.5 * Math.sin((2 * Math.PI * 440 * frame) / RATE);
		view.setInt16(44 + frame * 2, Math.round(sample * 32767), true);
	}
	const stem = word(values, taken).toLowerCase();
	return { file: { name: `${stem}.wav`, bytes }, stem, seconds };
}

/** A plain text file named after a word unlike `taken`, as notes.txt is: not a picture, sound, video or presentation. */
export function textFile(values: Random, taken: readonly string[] = []): HeadlessFile {
	const name = `${word(values, taken).toLowerCase()}.txt`;
	const text = `${word(values)} ${word(values).toLowerCase()}, plain text.\n`;
	return { name, bytes: new TextEncoder().encode(text) };
}

/** A fixture such as clip.mp4 under a name made for the run, as a media object takes its name from its file. */
export function renamed(file: HeadlessFile, values: Random): { file: HeadlessFile; stem: string } {
	const stem = word(values).toLowerCase();
	const name = `${stem}${file.name.slice(file.name.lastIndexOf("."))}`;
	return { file: { name, bytes: file.bytes }, stem };
}

// The state

/** An object's picture fields; throws when it has none, as for an object that is no picture. */
export function pictureOf(object: SlideObject): SlidesPicture {
	if (object.picture === null) throw new Error(`${object.name} is a ${object.kind}, not a picture`);
	return object.picture;
}

/** An object's media fields; throws when it has none, as for an object that is no audio or video. */
export function mediaOf(object: SlideObject): SlidesMedia {
	if (object.media === null)
		throw new Error(`${object.name} is a ${object.kind}, not audio or video`);
	return object.media;
}

/** Every stroke of the ink objects of `objects`, as the state gives them. */
export function strokesOf(objects: readonly SlideObject[]): (readonly SlidesPoint[])[] {
	return objects.flatMap((object) => (object.ink === null ? [] : [...object.ink.strokes]));
}

/** The menu the menu bar shows just after View, such as Picture while a picture is selected. */
export function menuAfterView(tool: Slides): string | undefined {
	const { menus } = tool.state();
	expect(menus, "the menu bar's menus").toContain("View");
	return menus[menus.indexOf("View") + 1];
}

/**
 * Expects a saved image to be a frame of clip.mp4 by its size, 320 x 240 px. Its colours are not read,
 * since they would depend on decoding H.264.
 */
export function expectClipFrame(image: SavedImage): void {
	expect([image.info.width, image.info.height], `${image.path}'s size`).toEqual([320, 240]);
}

/** Expects a saved image to be `picture`'s: a PNG of its size, its left half and right half in their colours. */
export function expectSamePicture(image: SavedImage, picture: MadePicture): void {
	expect(image.info, `${image.path}'s format and size`).toEqual({
		format: "png",
		width: picture.width,
		height: picture.height,
	});
	const pixels = decodePng(image.bytes);
	const y = picture.height / 2;
	expect(pixels.colour(picture.width / 4, y), "the left half").toBe(picture.left);
	expect(pixels.colour((picture.width * 3) / 4, y), "the right half").toBe(picture.right);
}

// Saved presentations

/** The slide at `position`, from 1, of a saved presentation; throws when there is none. */
export function savedSlide(pptx: Pptx, position = 1): PptxSlide {
	const slide = pptx.slides[position - 1];
	if (slide === undefined) throw new Error(`The saved file has no slide ${position}`);
	return slide;
}

/** The name without its namespace prefix, such as svgBlip for asvg:svgBlip. */
const localName = (name: string) => name.slice(name.indexOf(":") + 1);

/** Every element below `element` whose name, without its prefix, is `local`, such as svgBlip for asvg:svgBlip. */
export function byLocalName(element: XmlElement | undefined, local: string): XmlElement[] {
	if (element === undefined) return [];
	return element.children.flatMap((child) => [
		...(localName(child.name) === local ? [child] : []),
		...byLocalName(child, local),
	]);
}

/** A picture's a:blip in its p:blipFill; throws when it has none. */
export function blipOf(shape: PptxShape): XmlElement {
	const blip = find(shape.xml, "p:blipFill/a:blip");
	if (blip === undefined) throw new Error(`${shape.name} has no p:blipFill/a:blip`);
	return blip;
}

/** A part of the package that `path` relates to with relationship `id`. */
export function relatedPart(pptx: Pptx, path: string, id: string | undefined): string {
	const target = pptx.relationships(path).find((each) => each.id === id)?.target;
	if (target === undefined || !pptx.has(target)) {
		throw new Error(`${path} has no part for relationship ${id}`);
	}
	return target;
}

/** An image part of a saved presentation, with its format and size. */
export interface SavedImage {
	readonly path: string;
	readonly bytes: Uint8Array;
	readonly info: ImageInfo;
}

function savedPart(pptx: Pptx, path: string): SavedImage {
	const bytes = pptx.bytes(path);
	return { path, bytes, info: imageInfo(bytes) };
}

/** The image a saved picture's a:blip embeds: the picture itself, a video's poster frame or an SVG's PNG copy. */
export function savedImage(pptx: Pptx, slide: PptxSlide, shape: PptxShape): SavedImage {
	return savedPart(pptx, relatedPart(pptx, slide.path, blipOf(shape).attributes["r:embed"]));
}

/** The SVG image a saved picture's a:blip carries in its asvg:svgBlip extension, or undefined when it has none. */
export function savedSvg(pptx: Pptx, slide: PptxSlide, shape: PptxShape): SavedImage | undefined {
	const svg = byLocalName(blipOf(shape), "svgBlip")[0];
	if (svg === undefined) return undefined;
	return savedPart(pptx, relatedPart(pptx, slide.path, svg.attributes["r:embed"]));
}

/** A saved picture's crop, a:srcRect's l, t, r and b in thousandths of a percent of its size, 0 where it has none. */
export function srcRect(shape: PptxShape): { l: number; t: number; r: number; b: number } {
	const rect = find(shape.xml, "p:blipFill/a:srcRect")?.attributes ?? {};
	const side = (name: string) => Number(rect[name] ?? 0);
	return { l: side("l"), t: side("t"), r: side("r"), b: side("b") };
}

/** The tolerance of an a:srcRect value for a picture `size` points across: 0.1 pt, and never less than 10. */
export function cropTolerance(size: number): number {
	return Math.max(10, (0.1 / size) * 100_000);
}

/** The effect elements of a saved picture's a14:imgEffect list, such as a14:brightnessContrast. */
export function imageEffects(shape: PptxShape): XmlElement[] {
	return descendants(blipOf(shape), "a14:imgEffect").flatMap((effect) => [...effect.children]);
}

/** The names of a saved picture's artistic effects, such as a14:artisticBlur. */
export function artisticEffects(shape: PptxShape): string[] {
	return imageEffects(shape)
		.map((effect) => effect.name)
		.filter((name) => name.startsWith("a14:artistic"));
}

/** The shape named `name` on a saved slide's picture: the shape and the image it embeds. */
export function savedPicture(
	pptx: Pptx,
	name: string,
	position = 1,
): { slide: PptxSlide; shape: PptxShape; image: SavedImage } {
	const slide = savedSlide(pptx, position);
	const shape = shapeNamed(slide, name);
	return { slide, shape, image: savedImage(pptx, slide, shape) };
}

/** The parts a saved audio or video embeds or links: a:audioFile's or a:videoFile's r:link and p14:media's r:embed. */
export function mediaParts(pptx: Pptx, slide: PptxSlide, shape: PptxShape): Uint8Array[] {
	const nonVisual = find(shape.xml, "p:nvPicPr/p:nvPr");
	const ids = [
		...["a:audioFile", "a:videoFile"].map((name) => find(nonVisual, name)?.attributes["r:link"]),
		...descendants(nonVisual, "p14:media").map((media) => media.attributes["r:embed"]),
	].filter((id): id is string => id !== undefined);
	return ids
		.map((id) => pptx.relationships(slide.path).find((each) => each.id === id)?.target)
		.filter((target): target is string => target !== undefined && pptx.has(target))
		.map((target) => pptx.bytes(target));
}

/** The p:timing element of a saved slide's media, such as p:audio or p:video, whose target is `shape`. */
export function mediaTiming(slide: PptxSlide, shape: PptxShape, element: string): XmlElement {
	const found = descendants(find(slide.xml, "p:timing"), element).find((node) =>
		descendants(node, "p:spTgt").some((target) => target.attributes.spid === String(shape.id)),
	);
	if (found === undefined)
		throw new Error(`${slide.path}'s p:timing has no ${element} for ${shape.name}`);
	return found;
}

// Ink

/** A saved ink object: the content part its p:contentPart relates to, and the brush of its first stroke. */
export interface SavedInk {
	readonly name: string;
	readonly path: string;
	readonly contentType: string;
	/** The brush's colour as #RRGGBB. */
	readonly colour: string;
	/** The brush's width in millimetres. */
	readonly width: number;
	/** True for a transparent stroke: a brush transparency above 0, or the highlighter's maskPen raster operation. */
	readonly transparent: boolean;
}

const MILLIMETRES: Record<string, number> = {
	cm: 10,
	mm: 1,
	in: 25.4,
	pt: 25.4 / 72,
	px: 25.4 / 96,
};

function brushOf(ink: XmlElement): Omit<SavedInk, "name" | "path" | "contentType"> {
	const brushes = byLocalName(ink, "brush");
	const reference = (byLocalName(ink, "trace")[0]?.attributes.brushRef ?? "").replace(/^#/, "");
	const brush = brushes.find((each) => each.attributes["xml:id"] === reference) ?? brushes[0];
	const property = (name: string) =>
		byLocalName(brush, "brushProperty").find((each) => each.attributes.name === name)?.attributes;
	const width = property("width");
	const transparency = Number(property("transparency")?.value ?? 0);
	return {
		colour: (property("color")?.value ?? "").toUpperCase(),
		width: Number(width?.value ?? Number.NaN) * (MILLIMETRES[width?.units ?? "cm"] ?? Number.NaN),
		transparent: transparency > 0 || property("rasterOp")?.value === "maskPen",
	};
}

/** The ink objects of the slide at `position`, from 1, of a saved presentation, in drawing order: each p:contentPart, its InkML part and the brush it draws with. */
export function savedInk(pptx: Pptx, position = 1): SavedInk[] {
	const slide = savedSlide(pptx, position);
	return byLocalName(slide.xml, "contentPart").map((part) => {
		const path = relatedPart(pptx, slide.path, part.attributes["r:id"]);
		return {
			name: byLocalName(part, "cNvPr")[0]?.attributes.name ?? "",
			path,
			contentType: pptx.contentType(path) ?? "",
			...brushOf(pptx.xml(path)),
		};
	});
}

// Equations

/** The m:oMath elements in a saved shape's text, in order. */
export function savedMaths(shape: PptxShape): XmlElement[] {
	return descendants(shape.xml, "m:oMath");
}
