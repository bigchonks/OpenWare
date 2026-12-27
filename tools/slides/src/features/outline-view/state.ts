import type { SlidesOutlineSlide } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import { sessionAsking } from "../../model/asking-session.ts";
import { collapsedSlides, expandSlide, setCollapsedSlides } from "../../model/collapsed-slides.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import {
	changePresentation,
	changeSlides,
	currentNumber,
	currentSlide,
	documentPackage,
	slides,
	type TextSelection,
} from "../../model/document.ts";
import { atLevel, canStepLevel, stepLevel } from "../../model/lists.ts";
import { objectNamed, selectObjects, selectText } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import {
	filledTexts,
	type OutlineCursor,
	outlineCursor,
	shownTexts,
	type TextObject,
	titleOf,
} from "../../model/outline-cursor.ts";
import {
	addLines,
	addOutlinedSlide,
	asPlainLine,
	canStartSlide,
	type LinePlace,
	type LinePosition,
	type PlacedLines,
	paragraphsOf,
	withLines,
} from "../../model/outline-edit.ts";
import { linesOfText, outlineTexts } from "../../model/outline-lines.ts";
import type { OfficePackage } from "../../model/package.ts";
import { isFooter } from "../../model/placeholder.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { promptOf } from "../../model/prompt.ts";
import { removeSlides } from "../../model/remove-slides.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { orderSlides } from "../../model/slide-list.ts";
import { type DrawnText, plainText } from "../../model/text.ts";
import { textBody } from "../../model/text-body.ts";
import { changeParagraphs, copyParagraphs, paragraphsIn } from "../../model/text-edit.ts";
import { typeText } from "../../model/type-text.ts";
import { view } from "../../model/view.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** Up or down the Outline. */
type Step = -1 | 1;

/** How many slides text typed into a title may start at once. */
const MOST_STARTED = 100;

/** Whether the Demote dialog asks if the slide's notes and graphics may go. */
const [isAskingDemote, setIsAskingDemote] = createSignal(false);

export { isAskingDemote };

/** What the Outline shows of each slide, whatever the view. */
export function outlineState(): SlidesOutlineSlide[] {
	return slides().map((slide) => ({
		title: slide.title,
		body: shownTexts(slide).flatMap(({ text }) => linesOfText(text)),
		collapsed: collapsedSlides().has(slide.path),
	}));
}

// The text cursor

/** The offset that a paragraph of a text starts at. */
function startOfLine(text: DrawnText, index: number): number {
	const before = linesOfText(text).slice(0, index);
	return before.reduce((total, line) => total + line.text.length + 1, 0);
}

/** What is selected, as offsets from the start of the paragraph at `index`. */
function selectionFrom({ object, selection }: OutlineCursor, index: number): TextSelection {
	const start = startOfLine(object.text, index);
	const { isBackward = false } = selection;
	return {
		start: Math.max(0, selection.start - start),
		end: Math.max(0, selection.end - start),
		isBackward,
	};
}

/** Changes the presentation to `pack`, and selects text that starts with the line at `line`, as far as there is any. */
function showLine(pack: OfficePackage, line: LinePosition, selection: TextSelection): void {
	batch(() => {
		changePresentation(pack, [line.path]);
		expandSlide(line.path);
		const { text } = objectNamed(line.name);
		if (text === null) return;
		const [start, length] = [startOfLine(text, line.index), plainText(text).length];
		selectText(line.name, {
			...selection,
			start: Math.min(length, start + selection.start),
			end: Math.min(length, start + selection.end),
		});
	});
}

/** The open presentation. Commands that ask for it are disabled without one. */
function openPackage(): OfficePackage {
	const pack = documentPackage();
	if (pack === null) throw new Error("No presentation is open");
	return pack;
}

/** A command that acts at the text cursor in the Outline, and so is disabled while that is elsewhere or `applies` tells that it changes nothing. */
function atCursor(
	run: (cursor: OutlineCursor, args: Arguments) => void,
	applies: (cursor: OutlineCursor) => boolean,
): Command {
	return {
		run(args) {
			const cursor = outlineCursor();
			if (cursor !== undefined) run(cursor, args);
		},
		disabled() {
			const cursor = outlineCursor();
			return cursor === undefined || !applies(cursor);
		},
	};
}

// Promote

/** The paragraphs of the text at the cursor, with those selected below level 1 a level up. */
function raisedLines({ object, first, last }: OutlineCursor): XmlElement[] {
	const body = changeParagraphs(textBody(object.source), (properties, index) => {
		const paragraph = object.text.paragraphs[index];
		const isRaised = first <= index && index <= last && (paragraph?.level ?? 1) > 1;
		return paragraph && isRaised ? atLevel(properties, paragraph, paragraph.level - 1) : undefined;
	});
	return paragraphsIn(body);
}

/** The indexes of the selected paragraphs that become titles. */
function titleIndexes({ object, first, last }: OutlineCursor): number[] {
	return object.text.paragraphs.flatMap(({ level }, index) =>
		first <= index && index <= last && level === 1 ? [index] : [],
	);
}

/** Makes slides of the lines from each of `starts` on, with what the slide shows below them. */
function startSlides(cursor: OutlineCursor, starts: readonly number[]): void {
	const { slide, object } = cursor;
	const before = openPackage();
	const lines = raisedLines(cursor);
	const texts = filledTexts(slide);
	const later = texts.slice(texts.indexOf(object) + 1);
	const from = { pack: before, path: slide.path };
	const added: PlacedLines[] = [];
	for (const [place, start] of starts.entries()) {
		const next = starts[place + 1];
		const body = lines.slice(start + 1, next);
		if (next === undefined) body.push(...later.flatMap(paragraphsOf));
		const { pack, path } = added.at(-1) ?? from;
		const title = { ...from, paragraphs: lines.slice(start, start + 1) };
		added.push(addOutlinedSlide(pack, path, title, { ...from, paragraphs: body }));
	}
	const [[start = 0], [shown], last] = [starts, added, added.at(-1)];
	if (shown === undefined || last === undefined) return;
	const kept = withLines(last.pack, slide.path, object, lines.slice(0, start));
	const pack = later.reduce((left, text) => withLines(left, slide.path, text, []), kept);
	showLine(pack, shown, selectionFrom(cursor, start));
}

function promote(cursor: OutlineCursor): void {
	const starts = titleIndexes(cursor);
	if (starts.length === 0) stepLevel(-1);
	else startSlides(cursor, starts);
}

// Demote

/** Whether an object goes with its slide when the slide's title is demoted. */
function isLostWithSlide(object: DrawnObject): boolean {
	const isPart = isFooter({ type: object.placeholder ?? "" }) || promptOf(object) !== null;
	return !isPart;
}

/** Whether a slide has notes or objects that are not in the Outline. */
function holdsMore({ notes, objects }: DrawnSlide): boolean {
	const outlined = new Set<DrawnObject | undefined>([titleOf(objects), ...outlineTexts(objects)]);
	const others = objects.filter((object) => !outlined.has(object));
	return notes !== "" || others.some(isLostWithSlide);
}

/** Moves a slide's title and text to the end of the slide before, and deletes the slide. */
function joinSlideBefore(cursor: OutlineCursor, isConfirmed: boolean | undefined): void {
	const { slide, position, object } = cursor;
	const target = slides()[position - 2];
	if (target === undefined) return;
	if (holdsMore(slide)) {
		if (isConfirmed === undefined) throw new Question(t("outline-view.demote-question"));
		if (!isConfirmed) return;
	}
	const pack = openPackage();
	const others = filledTexts(slide).flatMap(paragraphsOf);
	const paragraphs = [...paragraphsOf(object).map(asPlainLine), ...others];
	const taken = { pack, path: slide.path, paragraphs };
	const joined = addLines(pack, taken, { path: target.path, side: "end" });
	const left = removeSlides(joined.pack, new Set([slide.path]));
	showLine(left, joined, selectionFrom(cursor, 0));
}

function demote(cursor: OutlineCursor, args: Arguments): void {
	const isConfirmed = optionalFlag(args, "confirm");
	if (cursor.isTitle) joinSlideBefore(cursor, isConfirmed);
	else stepLevel(1);
}

function canDemote({ isTitle, position }: OutlineCursor): boolean {
	return isTitle ? position > 1 : canStepLevel(1);
}

/** Demotes what is at the cursor. The Demote dialog asks first where that deletes more than the title's slide. */
export function demoteInOutline(session: Session): void {
	const asking = sessionAsking(session, () => setIsAskingDemote(true));
	runCommand(asking, "paragraph.outline-demote");
}

/** Answers the Demote dialog. */
export function answerDemote(session: Session, isConfirmed: boolean): void {
	setIsAskingDemote(false);
	runCommand(session, "paragraph.outline-demote", { confirm: isConfirmed });
}

// Move Up and Move Down

/** Some of the lines of one of a slide's texts. */
interface Lines {
	readonly path: string;
	readonly object: TextObject;
	readonly first: number;
	readonly last: number;
}

/** Takes lines out of their text and puts them somewhere else. */
function passLines({ path, object, first, last }: Lines, to: LinePlace): PlacedLines {
	const [pack, lines] = [openPackage(), paragraphsOf(object)];
	const taken = { pack, path, paragraphs: lines.slice(first, last + 1) };
	// They are added first, so that no part that they use is left out in between.
	const added = addLines(pack, taken, to);
	const left = lines.toSpliced(first, last - first + 1);
	return { ...added, pack: withLines(added.pack, path, object, left) };
}

/** Moves the selected lines past one line of their own text. */
function moveInText(cursor: OutlineCursor, step: Step): void {
	const { slide, object, first, last } = cursor;
	const lines = paragraphsOf(object);
	const moved = lines.splice(first, last - first + 1);
	const index = first + step;
	const pack = withLines(openPackage(), slide.path, object, lines.toSpliced(index, 0, ...moved));
	showLine(pack, { path: slide.path, name: object.name, index }, selectionFrom(cursor, first));
}

/** Where the selected lines go past the end of their text: to the next text of the slide, or to the next slide. */
function placeBeyond(cursor: OutlineCursor, step: Step): LinePlace | undefined {
	const { slide, position, object } = cursor;
	const texts = filledTexts(slide);
	const text = texts[texts.indexOf(object) + step];
	const side = step === 1 ? "start" : "end";
	if (text !== undefined) return { path: slide.path, text, side };
	const target = slides()[position - 1 + step];
	return target && { path: target.path, side };
}

/** Whether the selected lines have others of their text on the side that they move to. */
function hasLineBeyond({ object, first, last }: OutlineCursor, step: Step): boolean {
	return step === 1 ? last < object.text.paragraphs.length - 1 : first > 0;
}

function moveLines(cursor: OutlineCursor, step: Step): void {
	if (hasLineBeyond(cursor, step)) {
		moveInText(cursor, step);
		return;
	}
	const { slide, object, first, last } = cursor;
	const place = placeBeyond(cursor, step);
	if (place === undefined) return;
	const passed = passLines({ path: slide.path, object, first, last }, place);
	showLine(passed.pack, passed, selectionFrom(cursor, first));
}

/** The line of text that a title moves past, and where that then goes: from the slide before to below this title, or from below it to the slide before. */
function lineAcross(
	{ slide, position }: OutlineCursor,
	step: Step,
): { lines: Lines; to: LinePlace } | undefined {
	const before = slides()[position - 2];
	if (before === undefined || collapsedSlides().has(slide.path)) return undefined;
	const [from, to] = step === 1 ? [slide, before] : [before, slide];
	const object = shownTexts(from).at(step === 1 ? 0 : -1);
	if (object === undefined) return undefined;
	const index = step === 1 ? 0 : object.text.paragraphs.length - 1;
	return {
		lines: { path: from.path, object, first: index, last: index },
		to: { path: to.path, side: step === 1 ? "end" : "start" },
	};
}

/** Moves a slide past the one beside it. */
function moveSlide({ slide, position }: OutlineCursor, step: Step): void {
	const paths = slides().map(({ path }) => path);
	const [moved = slide.path] = paths.splice(position - 1, 1);
	const order = paths.toSpliced(position - 1 + step, 0, moved);
	changeSlides(orderSlides(openPackage(), order, new Set([moved])));
}

/** Moves a title past the line beside it, or its slide where that is collapsed or has another title beside it. */
function moveTitle(cursor: OutlineCursor, step: Step): void {
	const across = lineAcross(cursor, step);
	if (across === undefined) {
		moveSlide(cursor, step);
		return;
	}
	batch(() => {
		changeSlides(passLines(across.lines, across.to).pack);
		expandSlide(across.to.path);
	});
}

function canMove(cursor: OutlineCursor, step: Step): boolean {
	const hasSlideBeyond = slides()[cursor.position - 1 + step] !== undefined;
	if (cursor.isTitle) return hasSlideBeyond || lineAcross(cursor, step) !== undefined;
	return hasLineBeyond(cursor, step) || placeBeyond(cursor, step) !== undefined;
}

function moving(step: Step): Command {
	return atCursor(
		(cursor) => (cursor.isTitle ? moveTitle(cursor, step) : moveLines(cursor, step)),
		(cursor) => canMove(cursor, step),
	);
}

// Typing

/** Types lines in a title: the first there, and each other one as the title of a new slide. What came after the cursor goes on to the last. */
function typeTitles({ slide, object, selection }: OutlineCursor, lines: readonly string[]): void {
	const [first = "", ...others] = lines;
	const from = { pack: openPackage(), path: slide.path };
	const length = plainText(object.text).length;
	const { end } = selection;
	const rest = { start: end, end: length, slideNumber: currentNumber() };
	const tail = end === length ? [] : copyParagraphs(textBody(object.source), rest);
	typeText(first, { ...selection, end: length });
	let path = slide.path;
	for (const [index, line] of others.entries()) {
		const title = { ...from, paragraphs: index === others.length - 1 ? tail : [] };
		const added = addOutlinedSlide(openPackage(), path, title, { ...from, paragraphs: [] });
		showLine(added.pack, added, { start: 0, end: 0 });
		typeText(line);
		path = added.path;
	}
}

/** The lines that a command types in a title of the Outline, or undefined where it types none after another. */
function typedTitles(cursor: OutlineCursor | undefined, { text }: Arguments) {
	if (cursor === undefined || !cursor.isTitle || typeof text !== "string") return undefined;
	const lines = text.split(/\r\n|\r|\n/);
	return lines.length > 1 && canStartSlide(cursor.slide) ? lines : undefined;
}

/** The command that types text, for which Enter in a title of the Outline starts a slide. */
function typing(type: Command | undefined): Command {
	return {
		...type,
		run(args) {
			const cursor = outlineCursor();
			const lines = typedTitles(cursor, args);
			if (cursor === undefined || lines === undefined) return type?.run(args);
			if (lines.length > MOST_STARTED) {
				throw new Error(t("problem.many-slides", { count: MOST_STARTED }));
			}
			batch(() => typeTitles(cursor, lines));
			return undefined;
		},
	};
}

// Collapse and Expand

/** Collapses the slides at `paths`. A text cursor in what no longer shows goes to the title. */
function collapse(paths: readonly string[]): void {
	const cursor = outlineCursor();
	batch(() => {
		setCollapsedSlides((before) => new Set([...before, ...paths]));
		if (cursor === undefined || cursor.isTitle) return;
		if (!collapsedSlides().has(cursor.slide.path)) return;
		const title = titleOf(cursor.slide.objects);
		if (title === undefined) selectObjects([]);
		else selectText(title.name, { start: 0, end: 0 });
	});
}

function isCurrentCollapsed(): boolean {
	return collapsedSlides().has(currentSlide()?.path ?? "");
}

/** A command on what the Outline shows of the current slide. */
function onCurrent(run: (path: string) => void, applies: () => boolean): Command {
	return {
		run() {
			const slide = currentSlide();
			if (slide !== undefined) run(slide.path);
		},
		disabled: () => view() !== "outline" || currentSlide() === undefined || !applies(),
	};
}

/** The commands of the Outline, with the one that types text as it works there. */
export function outlineViewCommands(given: { readonly type: Command | undefined }): Commands {
	return {
		"text.type": typing(given.type),
		"paragraph.outline-promote": atCursor(promote, ({ isTitle }) => !isTitle),
		// Repeated, it asks again, as another slide may have notes and graphics to lose.
		"paragraph.outline-demote": { ...atCursor(demote, canDemote), repeats: () => ({}) },
		"paragraph.outline-move-up": moving(-1),
		"paragraph.outline-move-down": moving(1),
		"view.outline-collapse": onCurrent(
			(path) => collapse([path]),
			() => !isCurrentCollapsed(),
		),
		"view.outline-expand": onCurrent(expandSlide, isCurrentCollapsed),
		"view.outline-collapse-all": onCurrent(
			() => collapse(slides().map(({ path }) => path)),
			() => slides().some(({ path }) => !collapsedSlides().has(path)),
		),
		"view.outline-expand-all": onCurrent(
			() => setCollapsedSlides(new Set<string>()),
			() => collapsedSlides().size > 0,
		),
	};
}
