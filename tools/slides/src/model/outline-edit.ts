import { t } from "../text.ts";
import { addSlide } from "./add-slide.ts";
import { changeLayout } from "./change-layout.ts";
import { copyRelated } from "./copy-related.ts";
import type { DrawnObject } from "./objects.ts";
import { type TextObject, titleOf } from "./outline-cursor.ts";
import { outlineTexts } from "./outline-lines.ts";
import { type OfficePackage, readPart } from "./package.ts";
import { type DrawnSlide, type Layout, readPresentation } from "./presentation.ts";
import { withSlideRoot } from "./slide-root.ts";
import { plainText } from "./text.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { paragraphsIn, withParagraphs } from "./text-edit.ts";
import { usualLayout } from "./usual-layout.ts";
import { childElements, element, replaceElement, withChildren, type XmlElement } from "./xml.ts";

/** Paragraphs, as a:p, of a slide of a presentation as it was. */
export interface TakenLines {
	readonly pack: OfficePackage;
	/** The path of the slide. */
	readonly path: string;
	readonly paragraphs: readonly XmlElement[];
}

/** Where paragraphs go below a slide's title. */
export interface LinePlace {
	readonly path: string;
	/** The text that takes them; the first or last one of the slide unless given. */
	readonly text?: DrawnObject;
	readonly side: "start" | "end";
}

/** A line of a slide's text: the name of the object that holds it, and its place there, from 0. */
export interface LinePosition {
	readonly path: string;
	readonly name: string;
	readonly index: number;
}

/** A presentation with paragraphs put somewhere, and where the first of them is. */
export interface PlacedLines extends LinePosition {
	readonly pack: OfficePackage;
}

/** The slide at `path` as it is in `pack`. */
function slideIn(pack: OfficePackage, path: string): DrawnSlide {
	const slide = readPresentation(pack).slides.find((each) => each.path === path);
	if (slide === undefined) throw new Error("The slide is not in the presentation");
	return slide;
}

/** The paragraphs of an object's text, an empty one where it has none. */
export function paragraphsOf({ source }: DrawnObject): XmlElement[] {
	return paragraphsIn(textBody(source));
}

/** The paragraphs of an object's text, or none while it has no characters. */
function filledParagraphs(object: DrawnObject): XmlElement[] {
	return plainText(object.text) === "" ? [] : paragraphsOf(object);
}

/** A paragraph without properties of its own, so that it looks as the text it goes into has it. */
export function asPlainLine(paragraph: XmlElement): XmlElement {
	return withChildren(
		paragraph,
		childElements(paragraph).filter(({ name }) => name !== "a:pPr"),
	);
}

/** The package with `paragraphs` as the text of an object of the slide at `path`, or with an empty text. */
export function withLines(
	pack: OfficePackage,
	path: string,
	{ source }: DrawnObject,
	paragraphs: readonly XmlElement[],
): OfficePackage {
	const lines = paragraphs.length === 0 ? [element("a:p")] : paragraphs;
	const shape = withTextBody(source, withParagraphs(textBody(source), lines));
	return withSlideRoot(pack, path, replaceElement(readPart(pack, path), source, shape));
}

/** Gives a slide with no text below its title a layout that has some, and fails where there is none. */
function withBodyText(pack: OfficePackage, path: string): OfficePackage {
	const slide = slideIn(pack, path);
	if (outlineTexts(slide.objects).length > 0) return pack;
	const layout = slide.master.layouts.find(({ type }) => type === "obj");
	const changed = layout === undefined ? pack : changeLayout(pack, slide, layout);
	if (outlineTexts(slideIn(changed, path).objects).length > 0) return changed;
	throw new Error(t("problem.no-body-text"));
}

/** The text of a slide that paragraphs go into. */
function receivingText({ objects }: DrawnSlide, { text, side }: LinePlace): TextObject {
	const texts = outlineTexts(objects);
	const filled = texts.filter((each) => plainText(each.text) !== "");
	const named = texts.find(({ source }) => source === text?.source);
	const found = named ?? filled.at(side === "start" ? 0 : -1) ?? texts[0];
	if (found === undefined) throw new Error("The slide has no text below its title");
	return found;
}

/** Copies paragraphs to a place below a slide's title. */
export function addLines(
	start: OfficePackage,
	{ paragraphs, ...from }: TakenLines,
	place: LinePlace,
): PlacedLines {
	const { path, side } = place;
	const ready = withBodyText(start, path);
	const { pack, elements } = copyRelated(ready, path, { ...from, isSame: true }, paragraphs);
	const text = receivingText(slideIn(pack, path), place);
	const own = filledParagraphs(text);
	const lines = side === "start" ? [...elements, ...own] : [...own, ...elements];
	return {
		pack: withLines(pack, path, text, lines),
		path,
		name: text.name,
		index: side === "start" ? 0 : own.length,
	};
}

/** Whether a layout has a title, and also text below it where `hasBody` asks for that. */
function suits({ objects }: Layout, hasBody: boolean): boolean {
	return titleOf(objects) !== undefined && (!hasBody || outlineTexts(objects).length > 0);
}

/** The layout of a slide that the Outline starts after `slide`: the one New Slide gives, unless that has no place for its text. */
function startedLayout({ master, layout }: DrawnSlide, hasBody: boolean): Layout | undefined {
	const contents = master.layouts.filter(({ type }) => type === "obj");
	const usual = usualLayout(master.layouts, layout) ?? layout;
	return [usual, ...contents].find((each) => suits(each, hasBody));
}

/** Whether the Outline can start a slide with a title after `slide`. */
export function canStartSlide(slide: DrawnSlide): boolean {
	return startedLayout(slide, false) !== undefined;
}

/** Adds a slide after the one at `after`, with `title` as its title and `body` as the text below it. Gives where its title starts. */
export function addOutlinedSlide(
	start: OfficePackage,
	after: string,
	title: TakenLines,
	body: TakenLines,
): PlacedLines {
	const slide = slideIn(start, after);
	const index = readPresentation(start).slides.indexOf(slide) + 1;
	const hasBody = body.paragraphs.length > 0;
	const layout = startedLayout(slide, hasBody);
	if (layout === undefined) throw new Error(t("problem.no-body-text"));
	const { path, ...added } = addSlide(start, layout, index);
	const { paragraphs, ...from } = title;
	const plain = paragraphs.map(asPlainLine);
	const { pack, elements } = copyRelated(added.pack, path, { ...from, isSame: true }, plain);
	const object = titleOf(slideIn(pack, path).objects);
	if (object === undefined) throw new Error("The new slide has no title");
	const titled = elements.length === 0 ? pack : withLines(pack, path, object, elements);
	const filled = hasBody ? addLines(titled, body, { path, side: "start" }).pack : titled;
	return { pack: filled, path, name: object.name, index: 0 };
}
