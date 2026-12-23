import type {
	HeadlessFile,
	HeadlessSession,
	Slide,
	SlideObject,
	SlidesSaveOptions,
	SlidesState,
	SlidesTheme,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { expectNear } from "../../harness/office/session.ts";
import { fixture, opened, session } from "../../harness/validation.ts";
import { type Pptx, readPptx } from "./pptx-read.ts";

// What every Slides test needs: sessions with a new presentation, a fixture or a seeded deck open,
// the state's slides, objects and text by name, saving and reading the saved file, and the
// spec's tolerances. The files beside this one write presentations (pptx-write.ts, deck.ts) and
// read saved ones (pptx-read.ts); what tests use of them is exported here, so tests import from
// this file alone. make-fixtures.ts makes product/fixtures/slides/ again.

export type Slides = HeadlessSession<SlidesState>;

export { png, unzip } from "../../harness/office/binary.ts";
export {
	dialogSettings,
	expectNear,
	problemAfter,
} from "../../harness/office/session.ts";
export { HARBOR, OPENWARE, TEAL, themeFile } from "../../harness/office/theme.ts";
export {
	descendants,
	find,
	findAll,
	numberAt,
	textIn,
	type XmlElement,
} from "../../harness/office/xml.ts";
export { random, word } from "../../harness/seed.ts";
export { DECK, type MadeDeck, type MadeShape, makeDeck } from "./deck.ts";
export { LAYOUTS, type LayoutName, placeholderFrame } from "./ooxml.ts";
export * from "./pptx-read.ts";
export { allShapes } from "./pptx-shapes.ts";
export { type DeckSpec, type ShapeSpec, type SlideSpec, writePptx } from "./pptx-write.ts";
export { fixture };

/** The spec's tolerances: lengths within 0.1 pt, and "about" within 1 pt, 1 degree and 2 %. */
export const TOLERANCE = { length: 0.1, about: 1, angle: 1, share: 0.02 } as const;

// Sessions

/** Slides with a new presentation, as file.new makes it: the spec's "a new presentation". */
export async function newPresentation(): Promise<Slides> {
	const tool = await session<SlidesState>();
	await tool.run("file.new");
	return tool;
}

/** Slides with a fixture of product/fixtures/slides/ open, deck.pptx unless another is named. */
export function openFixture(name = "deck.pptx"): Promise<Slides> {
	return opened<SlidesState>(name);
}

/** Slides with `file` open, such as a deck made for the run: makeDeck(values).file. */
export async function openFile(file: HeadlessFile): Promise<Slides> {
	const tool = await session<SlidesState>();
	await tool.open([file]);
	return tool;
}

/** Saves as save() does with `options`, File > Save by default, and reads the presentation, template or show saved. */
export async function savePptx(tool: Slides, options: SlidesSaveOptions = {}): Promise<Pptx> {
	return readPptx(await tool.save({ ...options }));
}

// The state

/** The slide at `position`, from 1; throws when there is none. */
export function slideAt(tool: Slides, position: number): Slide {
	const slide = tool.state().slides[position - 1];
	if (slide === undefined)
		throw new Error(`There is no slide ${position}; there are ${tool.state().slides.length}`);
	return slide;
}

/** The current slide. */
export function currentSlide(tool: Slides): Slide {
	return slideAt(tool, tool.state().current ?? 0);
}

/** The slides' names as the thumbnail pane shows them: each one's title, or Slide <n>. */
export function slideNames(tool: Slides): string[] {
	return tool.state().slides.map((slide) => slide.name);
}

/** The names of a slide's objects, back to front, not counting those inside groups. */
export function objectNames(slide: Slide): string[] {
	return slide.objects.map((object) => object.name);
}

function everyObject(objects: readonly SlideObject[]): SlideObject[] {
	return objects.flatMap((object) => [object, ...everyObject(object.children)]);
}

/** The object named `name` on the slide at `position`, the current one unless given, in a group or not; throws when there is none. */
export function objectNamed(
	tool: Slides,
	name: string,
	position = tool.state().current ?? 0,
): SlideObject {
	const objects = everyObject(slideAt(tool, position).objects);
	const found = objects.find((object) => object.name === name);
	if (found === undefined) {
		throw new Error(
			`Slide ${position} has no object named ${name}; it has ${objects.map((object) => object.name).join(", ")}`,
		);
	}
	return found;
}

/** An object's paragraphs as text, line breaks as "\v"; none for an object without text. */
export function paragraphsOf(object: SlideObject): string[] {
	return (object.text?.paragraphs ?? []).map((paragraph) =>
		paragraph.runs.map((run) => run.text).join(""),
	);
}

/** An object's text with its paragraphs joined by "\n", as text.edit and text.select count offsets in it. */
export function textOf(object: SlideObject): string {
	return paragraphsOf(object).join("\n");
}

/** The theme of the slide at `position`, the current one unless given, through its slide master. */
export function themeOf(tool: Slides, position = tool.state().current ?? 0): SlidesTheme {
	const master = tool.state().presentation.masters[slideAt(tool, position).master - 1];
	if (master === undefined) throw new Error(`Slide ${position}'s slide master is missing`);
	return master.theme;
}

/** The numbers from `first` to `last`, both included, in order. */
export function numbers(first: number, last: number): number[] {
	return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}

// Commands

/** Makes the slide at `position` current, then selects the objects named, as clicks on them do. */
export async function selectObjects(
	tool: Slides,
	position: number,
	...names: string[]
): Promise<void> {
	await tool.run("slide.select", { slide: position });
	if (names.length > 0) await tool.run("object.select", { objects: names });
}

/** Selects the slide at the first position, then adds each other one, as Ctrl and a click does. */
export async function selectSlides(tool: Slides, ...positions: number[]): Promise<void> {
	const [first, ...others] = positions;
	if (first === undefined) return;
	await tool.run("slide.select", { slide: first });
	for (const slide of others) await tool.run("slide.select", { slide, mode: "toggle" });
}

// Expectations

interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** Expects a frame, of the state's object or a saved shape, to be `expected` within `tolerance`, 0.1 pt unless given. */
export function expectFrame(
	actual: Frame,
	expected: Frame,
	tolerance: number = TOLERANCE.length,
): void {
	for (const side of ["left", "top", "width", "height"] as const) {
		expectNear(actual[side], expected[side], tolerance, side);
	}
}
