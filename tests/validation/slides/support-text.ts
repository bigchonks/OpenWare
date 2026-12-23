import { expect } from "vitest";
import type {
	HeadlessFile,
	SlideObject,
	SlidesRun,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	DECK,
	dialogSettings,
	find,
	type MadeDeck,
	type MadeShape,
	makeDeck,
	openFile,
	type Pptx,
	type PptxParagraph,
	type PptxRun,
	type PptxShape,
	type Relationship,
	random,
	type Slides,
	savePptx,
	shapeNamed,
	textOf,
	word,
	writePptx,
	type XmlElement,
} from "./support.ts";

// What the tests of part B (text, slides.text to slides.autocorrect) share beyond support.ts:
// seeded decks open in a session, decks whose words leave out a text so the find tests decide
// where it occurs, the cursor and text selection, and the saved runs and paragraphs read as the
// criteria name them (a:rPr, a:pPr, a:bodyPr and their colours).

export type Values = ReturnType<typeof random>;

/** The fonts the tool bundles, as the Font box lists them. */
export const FONTS = [
	"Inter",
	"Lato",
	"Merriweather",
	"Montserrat",
	"Noto Sans",
	"Noto Serif",
	"Open Sans",
	"Playfair Display",
	"Roboto",
	"Roboto Mono",
	"Source Sans 3",
	"Source Serif 4",
	"Carlito",
	"Caladea",
	"Liberation Sans",
	"Liberation Serif",
	"Liberation Mono",
] as const;

/** A deck made for a test from its values, open in a session, with the values to draw more from. */
export interface Made {
	readonly values: Values;
	readonly deck: MadeDeck;
	readonly tool: Slides;
}

/** Opens a deck shaped like deck.pptx with words and places drawn for test `id` (makeDeck). */
export async function openMade(
	id: string,
	options: { readonly slides?: number; readonly shapes?: number } = {},
): Promise<Made> {
	const values = random(id);
	const deck = makeDeck(values, options);
	return { values, deck, tool: await openFile(deck.file) };
}

/** The made deck's first shape on slide 3, a rectangle holding a word, as deck.pptx's Box is. */
export function boxOf(deck: MadeDeck): MadeShape {
	const box = deck.shapes[0];
	if (box === undefined) throw new Error("The made deck has no shape on slide 3");
	return box;
}

/** A made title's two words, such as Kovami and tesuli. */
export function wordsOf(title: string | undefined): [string, string] {
	const [first = "", second = ""] = (title ?? "").split(" ");
	return [first, second];
}

/** Slide 2's content placeholder, which holds deck.pptx's three level-1 paragraphs. */
export const CONTENT = "Content Placeholder 2";

/** The item at `index` of `items`; throws naming `what` when there is none. */
export function nth<T>(items: readonly T[] | undefined, index: number, what: string): T {
	const found = items?.[index];
	if (found === undefined) {
		throw new Error(`There is no ${what} ${index + 1}; there are ${items?.length ?? 0}`);
	}
	return found;
}

/** The values of `items` once each, in the order they first come. */
export function distinct<T>(items: readonly T[]): T[] {
	return [...new Set(items)];
}

/** A word with its first letter capitalised and the rest in lower case, as Sentence case. makes it. */
export function capitalised(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

/** True for an OOXML boolean attribute that is on: 1 or true. */
export function isOn(value: string | undefined): boolean {
	return value === "1" || value === "true";
}

/** The state's runs of an object's text, paragraph after paragraph. */
export function stateRuns(object: SlideObject): SlidesRun[] {
	return (object.text?.paragraphs ?? []).flatMap((paragraph) => paragraph.runs);
}

/** The state's run of an object reading `text`; throws naming the runs there are. */
export function stateRun(object: SlideObject, text: string): SlidesRun {
	const runs = stateRuns(object);
	const found = runs.find((run) => run.text === text);
	if (found === undefined) {
		const texts = runs.map((run) => JSON.stringify(run.text)).join(", ");
		throw new Error(`${object.name} has no run reading ${text}; its runs are ${texts}`);
	}
	return found;
}

/** What each paragraph of an object's list draws before it, as the state's labels give it. */
export function labelsOf(object: SlideObject): string[] {
	return (object.text?.paragraphs ?? []).map((paragraph) => paragraph.label);
}

/** Each paragraph's list level of an object, from 1, as the state gives it. */
export function levelsOf(object: SlideObject): number[] {
	return (object.text?.paragraphs ?? []).map((paragraph) => paragraph.level);
}

/** Makes slide `slide` current and puts the text cursor in `object` at `at`, an offset or end. */
export async function editAt(
	tool: Slides,
	slide: number,
	object: string,
	at: number | "end" = "end",
): Promise<void> {
	await tool.run("slide.select", { slide });
	await tool.run("text.edit", { object, at });
}

/** Makes slide `slide` current and selects the characters from `start` to `end` of `object`. */
export async function selectText(
	tool: Slides,
	slide: number,
	object: string,
	[start, end]: readonly [number, number],
): Promise<void> {
	await tool.run("slide.select", { slide });
	await tool.run("text.select", { object, start, end });
}

/** Expects `command`'s dialog to open with `defaults` and to show `changed` once typed into it. */
export async function expectSettings(
	tool: Slides,
	command: string,
	defaults: Readonly<Record<string, unknown>>,
	changed: Readonly<Record<string, unknown>>,
): Promise<void> {
	expect(await dialogSettings(tool, command), `${command} as it opens`).toMatchObject(defaults);
	expect(await dialogSettings(tool, command, changed), `${command} as typed`).toMatchObject(
		changed,
	);
}

// Decks whose words the test decides

/** A word drawn for the run, unlike `taken`, holding none of `avoid` in any case; it joins `taken`. */
export function freshWord(values: Values, taken: string[], avoid: readonly string[] = []): string {
	for (;;) {
		const made = word(values, taken);
		const lower = made.toLowerCase();
		if (!avoid.some((part) => lower.includes(part.toLowerCase()))) {
			taken.push(made);
			return made;
		}
	}
}

/** The words of a deck shaped like deck.pptx: what each slide, its notes and its two shapes hold. */
export interface DeckTexts {
	/** Each slide's title, such as Kovami tesuli. */
	readonly titles: readonly [string, string, string];
	/** Slide 1's subtitle. */
	readonly subtitle: string;
	/** Slide 2's level-1 paragraphs. */
	readonly points: readonly string[];
	/** Slide 2's notes, its only notes page. */
	readonly notes: string;
	/** Slide 3's rectangle at deck.pptx's Box's place: its name and text. */
	readonly box: { readonly name: string; readonly text: string };
	/** The name of slide 3's oval at deck.pptx's Circle's place, which holds no text. */
	readonly circle: string;
}

/** Words for a deck shaped like deck.pptx, each unlike the others and holding none of `avoid`. */
export function drawTexts(values: Values, avoid: readonly string[] = []): DeckTexts {
	const taken: string[] = ["Title", "Content", "Subtitle", "Notes"];
	const draw = () => freshWord(values, taken, avoid);
	const title = () => `${draw()} ${draw().toLowerCase()}`;
	return {
		titles: [title(), title(), title()],
		subtitle: draw(),
		points: [draw(), draw(), draw()],
		notes: `${draw()} ${draw().toLowerCase()}`,
		box: { name: draw(), text: draw() },
		circle: draw(),
	};
}

/** A presentation like deck.pptx holding `texts`, with deck.pptx's layouts, places and fills. */
export function deckFile(name: string, texts: DeckTexts): HeadlessFile {
	const [box, circle] = DECK.slides[2].shapes;
	const [first, second, third] = texts.titles;
	const bytes = writePptx({
		slides: [
			{ layout: "Title Slide", text: [[first], [texts.subtitle]] },
			{ layout: "Title and Content", text: [[second], texts.points], notes: texts.notes },
			{
				layout: "Title Only",
				text: [[third]],
				shapes: [
					{ ...box, ...texts.box },
					{ ...circle, name: texts.circle },
				],
			},
		],
	});
	return { name: `${name.toLowerCase()}.pptx`, bytes };
}

/** Every object's text on every slide by slide and name, and each slide's notes, to compare. */
export function allTexts(tool: Slides): Record<string, string>[] {
	return tool.state().slides.map((slide) => ({
		...Object.fromEntries(slide.objects.map((object) => [object.name, textOf(object)])),
		"(notes)": slide.notes,
	}));
}

// The saved file

/** The shape named `name` on slide `slide`, from 1, of a saved presentation. */
export function shapeIn(pptx: Pptx, slide: number, name: string): PptxShape {
	const found = pptx.slides[slide - 1];
	if (found === undefined) throw new Error(`The saved presentation has no slide ${slide}`);
	return shapeNamed(found, name);
}

/** Saves the presentation and reads the shape named `name` on slide `slide` of it. */
export async function savedShape(tool: Slides, slide: number, name: string): Promise<PptxShape> {
	return shapeIn(await savePptx(tool), slide, name);
}

/** A saved shape's text runs (a:r, not line breaks or fields), paragraph after paragraph. */
export function runsOf(shape: PptxShape): PptxRun[] {
	return paragraphsIn(shape).flatMap((paragraph) =>
		paragraph.runs.filter((run) => run.kind === "run"),
	);
}

/** A saved shape's paragraphs; throws when it holds no text. */
export function paragraphsIn(shape: PptxShape): readonly PptxParagraph[] {
	if (shape.text === null) throw new Error(`${shape.name} was saved with no text body`);
	return shape.text.paragraphs;
}

/** The saved run of `shape` whose text is `text`; throws naming the runs there are. */
export function runWith(shape: PptxShape, text: string): PptxRun {
	const runs = runsOf(shape);
	const found = runs.find((run) => run.text === text);
	if (found === undefined) {
		const texts = runs.map((run) => JSON.stringify(run.text)).join(", ");
		throw new Error(`${shape.name} has no run reading ${text}; its runs are ${texts}`);
	}
	return found;
}

/** A run's a:rPr element, or what `path` names below it, such as a:highlight. */
export function inRun(run: PptxRun, path?: string): XmlElement | undefined {
	const properties = find(run.xml, "a:rPr");
	return path === undefined ? properties : find(properties, path);
}

/** A paragraph's a:pPr element, or what `path` names below it, such as a:lnSpc/a:spcPct. */
export function inParagraph(paragraph: PptxParagraph, path?: string): XmlElement | undefined {
	const properties = find(paragraph.xml, "a:pPr");
	return path === undefined ? properties : find(properties, path);
}

/** The bullet a saved paragraph sets of its own: a:buChar, a:buAutoNum, a:buBlip or a:buNone, or undefined when it sets none. */
export function bulletOf(paragraph: PptxParagraph): string | undefined {
	const bullets = ["a:buChar", "a:buAutoNum", "a:buBlip", "a:buNone"];
	return inParagraph(paragraph)?.children.find((child) => bullets.includes(child.name))?.name;
}

/** A saved shape's a:bodyPr element, or what `path` names below it, such as a:scene3d/a:camera. */
export function inBody(shape: PptxShape, path?: string): XmlElement | undefined {
	const body = find(shape.text?.xml, "a:bodyPr");
	return path === undefined ? body : find(body, path);
}

/** One value for each character of a saved shape's text, as `pick` reads it from the character's run; undefined for the "\n" between paragraphs. */
export function perCharacter<T>(shape: PptxShape, pick: (run: PptxRun) => T): (T | undefined)[] {
	return paragraphsIn(shape).flatMap((paragraph, index) => [
		...(index === 0 ? [] : [undefined]),
		...paragraph.runs.flatMap((run) => [...run.text].map(() => pick(run))),
	]);
}

const COLOURS = ["a:schemeClr", "a:srgbClr", "a:prstClr", "a:sysClr", "a:hslClr", "a:scrgbClr"];

/** The colour element `element` holds, such as a:schemeClr in a:solidFill. */
export function colourElement(element: XmlElement | undefined): XmlElement | undefined {
	return element?.children.find((child) => COLOURS.includes(child.name));
}

/** The colour `element` holds as its val: a scheme colour's name, such as accent2, or RRGGBB in upper case. */
export function colourIn(element: XmlElement | undefined): string | undefined {
	const colour = colourElement(element);
	const value = colour?.attributes.val;
	return colour?.name === "a:srgbClr" ? value?.toUpperCase() : value;
}

/** The fills, outline and effects a run sets of its own: the names of those a:rPr children. */
export function ownLooks(run: PptxRun): string[] {
	const looks = [
		"a:noFill",
		"a:solidFill",
		"a:gradFill",
		"a:blipFill",
		"a:pattFill",
		"a:grpFill",
		"a:ln",
		"a:effectDag",
	];
	const own = (inRun(run)?.children ?? []).filter((child) => looks.includes(child.name));
	const effects = inRun(run, "a:effectLst")?.children ?? [];
	return [...own.map((child) => child.name), ...effects.map((effect) => effect.name)];
}

/** The relationship a link element (a:hlinkClick or a:hlinkHover) on slide `slide`, from 1, points with. */
export function linkOf(
	pptx: Pptx,
	slide: number,
	link: XmlElement | undefined,
): Relationship | undefined {
	const id = link?.attributes["r:id"];
	const path = pptx.slides[slide - 1]?.path;
	if (id === undefined || id === "" || path === undefined) return undefined;
	return pptx.relationships(path).find((relationship) => relationship.id === id);
}

/** A saved shape's own link for a click or the pointer moving over it (p:cNvPr's a:hlinkClick or a:hlinkHover). */
export function shapeLink(shape: PptxShape, event: "click" | "over"): XmlElement | undefined {
	const names = find(shape.xml, "p:nvSpPr/p:cNvPr");
	return find(names, event === "click" ? "a:hlinkClick" : "a:hlinkHover");
}
