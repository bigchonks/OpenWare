import { batch, createSignal } from "solid-js";
import { textList } from "../../model/arguments.ts";
import { changeEach } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { lookOf, withLookFrom } from "../../model/copied-look.ts";
import { copyRelated } from "../../model/copy-related.ts";
import {
	changeSlides,
	currentNumber,
	currentSlide,
	documentPackage,
	presentationNumber,
	type TextRange,
} from "../../model/document.ts";
import { formatParagraphs } from "../../model/format-paragraphs.ts";
import {
	type FormattedText,
	formatText,
	formattedTexts,
	hasFormattedText,
} from "../../model/format-text.ts";
import {
	actedText,
	editedObject,
	editedText,
	outlinedObjects,
	selectedObjects,
	selectObjects,
} from "../../model/object-selection.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	isPainting,
	type PainterMode,
	painter,
	startPainting,
	stopPainting,
} from "../../model/painter.ts";
import { withSpacing } from "../../model/paragraph-properties.ts";
import { completeFormatting, withFormatting } from "../../model/run-properties.ts";
import { type DrawnParagraph, plainText } from "../../model/text.ts";
import { textBody } from "../../model/text-body.ts";
import { typedFormat } from "../../model/text-edit.ts";
import { withAttribute, type XmlElement } from "../../model/xml.ts";
import { isSameRange } from "../../shared/is-same-range.ts";

/** How a paragraph is aligned and spaced. */
type ParagraphFormatting = Pick<
	DrawnParagraph,
	"align" | "lineSpacing" | "spaceBefore" | "spaceAfter"
>;

/** What was copied of the selection's formatting, each part null where it has none. */
interface Formatting {
	/** How an object looks, as `lookOf` gives it. */
	readonly look: XmlElement | null;
	/** The a:rPr with all of the formatting of its text. */
	readonly text: XmlElement | null;
	readonly paragraph: ParagraphFormatting | null;
}

/** The formatting copied last, and the slide that it was on, as that was then. */
interface CopiedFormatting extends Formatting {
	readonly pack: OfficePackage;
	readonly path: string;
	/** Tells the presentation from others opened before or after it. */
	readonly presentation: number;
}

const [copied, setCopied] = createSignal<CopiedFormatting | null>(null);

/** Forgets what was copied and turns the painter off, as a new session does. */
export function resetFormatPainter(): void {
	setCopied(null);
	stopPainting();
}

// Copying

/** The part of a text whose formatting stands for all of it: the first that has characters, or else an empty paragraph. */
function firstPart({ parts }: FormattedText): TextRange | undefined {
	return parts.find(({ start, end }) => start < end) ?? parts[0];
}

/** The paragraph of a text that a part starts in, and where that paragraph starts and ends. */
function paragraphAt({ object }: FormattedText, { start }: TextRange) {
	const text = plainText(object.text);
	const before = text.slice(0, start).split("\n");
	const from = start - (before.at(-1)?.length ?? 0);
	const end = text.indexOf("\n", start);
	return {
		paragraph: object.text?.paragraphs[before.length - 1],
		start: from,
		end: end === -1 ? text.length : end,
	};
}

/** The a:rPr with all of the formatting that a part of a text shows, or that is typed at a text cursor. */
function textFormatting(
	{ object, cursor }: FormattedText,
	{ start, end }: TextRange,
	{ defaults }: DrawnParagraph,
): XmlElement {
	// What is typed after a character takes that one's formatting.
	const place = { start: start < end ? start + 1 : start, slideNumber: currentNumber() };
	const own = cursor?.typing ?? typedFormat(textBody(object.source), place);
	return completeFormatting(own === undefined ? defaults : [own, ...defaults]);
}

/** Whether what is selected holds all of a paragraph, as selected objects hold all of theirs. */
function holdsParagraph({ start, end }: TextRange): boolean {
	const range = editedText() === null ? null : actedText();
	return range === null || (range.start < range.end && range.start <= start && end <= range.end);
}

/** The formatting of the text that is selected, or of all the text of the selected objects. */
function selectedTextFormatting(): Pick<Formatting, "text" | "paragraph"> {
	const [text] = formattedTexts();
	const part = text && firstPart(text);
	if (text === undefined || part === undefined) return { text: null, paragraph: null };
	const { paragraph, ...range } = paragraphAt(text, part);
	if (paragraph === undefined) return { text: null, paragraph: null };
	return {
		text: textFormatting(text, part, paragraph),
		paragraph: holdsParagraph(range) ? paragraph : null,
	};
}

/** How the first selected object looks, or null while text is selected instead, or nothing that has a look to copy. */
function selectedLook(): XmlElement | null {
	const [[object], context] = [outlinedObjects(), currentSlide()?.colours];
	if (editedText() !== null || object === undefined || context === undefined) return null;
	return lookOf(object, context);
}

/** Whether anything is selected whose formatting can be copied or changed. */
function hasFormatting(): boolean {
	return hasFormattedText() || outlinedObjects().length > 0;
}

function copyFormatting(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	setCopied({
		pack,
		path: slide.path,
		presentation: presentationNumber(),
		look: selectedLook(),
		...selectedTextFormatting(),
	});
}

// Pasting

/** The look and the text's formatting of what was copied, using the parts of the presentation that the current slide is given for them. */
function readyFormatting({ pack: from, path, presentation, look, text }: CopiedFormatting) {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return { look: null, text: null };
	const origin = { pack: from, path, isSame: presentation === presentationNumber() };
	const given = [look, text].filter((each) => each !== null);
	const related = copyRelated(pack, slide.path, origin, given);
	if (related.pack !== pack) changeSlides(related.pack);
	const elements = [...related.elements];
	return {
		look: look === null ? null : (elements.shift() ?? null),
		text: elements[0] ?? null,
	};
}

function pasteLook(look: XmlElement): void {
	const context = currentSlide()?.colours;
	if (context === undefined || editedText() !== null) return;
	changeEach(outlinedObjects(), (_, object) => withLookFrom(object, look, context));
}

function pasteParagraph({ align, ...spacing }: ParagraphFormatting): void {
	formatParagraphs((properties) => {
		const aligned = withAttribute(properties, "algn", align);
		const spaced = withSpacing(aligned, "a:lnSpc", spacing.lineSpacing);
		const lowered = withSpacing(spaced, "a:spcBef", spacing.spaceBefore);
		return withSpacing(lowered, "a:spcAft", spacing.spaceAfter);
	});
}

/** Gives what was copied to the selected objects, or to the selected text alone while text is edited. */
function pasteFormatting(): void {
	const formatting = copied();
	if (formatting === null || !hasFormatting()) return;
	batch(() => {
		const { look, text } = readyFormatting(formatting);
		if (look !== null) pasteLook(look);
		if (text !== null) formatText((properties) => withFormatting(properties, text));
		if (formatting.paragraph !== null) pasteParagraph(formatting.paragraph);
	});
}

// Painting

/** Copies the selection's formatting for the painter to give. Changing only how it is on may leave nothing selected, and then what it gives stays. */
function paintWith(mode: PainterMode): void {
	batch(() => {
		if (hasFormatting()) copyFormatting();
		startPainting(mode);
	});
}

/** Gives what was copied to what was just selected, after which a painter that is on for one alone goes off. */
function paint(): void {
	pasteFormatting();
	if (painter() === "once") stopPainting();
}

/** Paints the objects that a click selected, and not those selected with them before. */
function paintObjects(args: Arguments): void {
	const selected = selectedObjects().map(({ name }) => name);
	const clicked = textList(args, "objects").filter((name) => selected.includes(name));
	if (clicked.length === 0) return;
	batch(() => {
		selectObjects(clicked);
		paint();
		selectObjects(selected);
	});
}

/** What is selected of a text, and the element of the object or table cell that holds it. */
function textSelection() {
	return { holder: editedObject()?.source, range: editedText() };
}

/** Paints the text that was just selected. A text cursor, or the text that was selected `before`, is none. */
function paintText(before: ReturnType<typeof textSelection>): void {
	const { holder, range } = textSelection();
	if (range === null || range.start === range.end) return;
	if (holder === before.holder && isSameRange(range, before.range)) return;
	paint();
}

/** The commands of the selection that the painter follows. */
interface SelectionCommands {
	readonly objects: Command | undefined;
	readonly text: Command | undefined;
	readonly none: Command | undefined;
}

/** The command that selects objects, which paints them while the painter is on. */
function paintingObjects(select: Command | undefined): Command {
	return {
		...select,
		run: (args) => {
			select?.run(args);
			if (isPainting()) paintObjects(args);
		},
		repeats: () => null,
	};
}

/** The command that selects text, which paints it while the painter is on. */
function paintingText(select: Command | undefined): Command {
	return {
		...select,
		run: (args) => {
			const before = textSelection();
			select?.run(args);
			if (isPainting()) paintText(before);
		},
		repeats: () => null,
	};
}

/** The command that selects nothing, which turns the painter off instead while it is on. */
function endingPainter(select: Command | undefined): Command {
	return { ...select, run: (args) => (isPainting() ? stopPainting() : select?.run(args)) };
}

/** A command that turns the painter on in a mode, or off where `isOn` tells that it is on already. */
function switchingPainter(mode: PainterMode, isOn: () => boolean): Command {
	return {
		run: () => (isOn() ? stopPainting() : paintWith(mode)),
		disabled: () => !isPainting() && !hasFormatting(),
	};
}

/** The commands of the painter, with those of the selection as they work with it. */
export function formatPainterCommands({ objects, text, none }: SelectionCommands): Commands {
	return {
		"object.select": paintingObjects(objects),
		"text.select": paintingText(text),
		"select.none": endingPainter(none),
		"format.painter": switchingPainter("once", isPainting),
		"format.painter-locked": switchingPainter("locked", () => painter() === "locked"),
		"format.copy-formatting": { run: copyFormatting, disabled: () => !hasFormatting() },
		"format.paste-formatting": {
			run: pasteFormatting,
			disabled: () => copied() === null || !hasFormatting(),
		},
	};
}
