import type { HeadlessSession, PressWordCount } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type CommandState, runCommand } from "../../model/command-actions.ts";
import { currentDocument, selection } from "../../model/document.ts";
import { OBJECT, readInline } from "../../model/inline.ts";
import type { Layout, PlacedLine } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { findPart, relatedPart } from "../../model/package.ts";
import { isEmpty } from "../../model/selection.ts";
import { settingsOf } from "../../model/settings.ts";
import { currentLayout } from "../../model/state.ts";
import {
	type ParagraphBlock,
	paragraphsWithin,
	readStory,
	type Story,
} from "../../model/stories.ts";
import { isWhole, selectedParts, type TextPart } from "../../model/text-parts.ts";
import { booleanAttribute, childrenNamed, findChild, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { countText, type TextCount } from "./logic/count-text.ts";

const COUNT = "review.word-count";

/** Whether the texts of text boxes, footnotes and endnotes count, as last chosen. */
const [includeNotes, setIncludeNotes] = createSignal(true);
const [dialogOpen, setDialogOpen] = createSignal(false);

export { dialogOpen, includeNotes };

/** Starts a session that counts every text. */
export function startWordCount(): void {
	batch(() => {
		setIncludeNotes(true);
		setDialogOpen(false);
	});
}

// The texts that count

/** The texts of the text boxes and shapes, without those in headers and footers. */
function objectStories({ drawings, main }: OpenDocument): Story[] {
	return drawings
		.flatMap(({ stories }) => [...stories.values()])
		.filter(({ part }) => part === main);
}

/** The footnotes or the endnotes of a document, without the lines that part them from the text. */
function noteStories({ pack, main }: OpenDocument, kind: "footnote" | "endnote"): Story[] {
	const part = relatedPart(pack, main, `${kind}s`);
	const root = part === undefined ? undefined : findPart(pack, part);
	if (part === undefined || root === undefined) return [];
	const plain = { where: null, tableStyle: undefined, automatic: undefined };
	return childrenNamed(root, `w:${kind}`)
		.filter((note) => (note.attributes["w:type"] ?? "normal") === "normal")
		.map((note) => readStory({ ...plain, part, trail: [root, note] }));
}

const extras = new WeakMap<OpenDocument, readonly ParagraphBlock[]>();

/** The paragraphs of the text boxes, the footnotes and the endnotes. */
function extraParagraphs(document: OpenDocument): readonly ParagraphBlock[] {
	const known = extras.get(document);
	if (known !== undefined) return known;
	const stories = [
		...objectStories(document),
		...noteStories(document, "footnote"),
		...noteStories(document, "endnote"),
	];
	const paragraphs = stories.flatMap(paragraphsWithin);
	extras.set(document, paragraphs);
	return paragraphs;
}

/** All the text of a document that counts. */
function documentParts(document: OpenDocument): TextPart[] {
	const paragraphs = paragraphsWithin(document.body);
	const all = includeNotes() ? [...paragraphs, ...extraParagraphs(document)] : paragraphs;
	return all.map((paragraph) => {
		const { length } = readInline(paragraph.element).text;
		return { paragraph, from: 0, to: length, mark: true };
	});
}

/** The selected text, or undefined while none is. */
function partsSelected(document: OpenDocument): TextPart[] | undefined {
	const selected = selection();
	if (selected.kind === "text" && isEmpty(selected)) return undefined;
	const parts = selectedParts(document, selected);
	return parts.length === 0 ? undefined : parts;
}

// Counting

/** The text of a part as it is counted, without deleted text, objects and the marks of notes. */
function countedText({ paragraph, from, to }: TextPart): string {
	return readInline(paragraph.element)
		.pieces.filter(({ change }) => change !== "deleted")
		.map(({ text, start }) => text.slice(Math.max(0, from - start), Math.max(0, to - start)))
		.join("")
		.replaceAll(OBJECT, "");
}

const counts = new WeakMap<XmlElement, TextCount>();

/** What a part holds, kept for whole paragraphs since every edit counts the document again. */
function countPart(part: TextPart): TextCount {
	if (!isWhole(part)) return countText(countedText(part));
	const { element } = part.paragraph;
	const known = counts.get(element);
	if (known !== undefined) return known;
	const count = countText(countedText(part));
	counts.set(element, count);
	return count;
}

function sum(values: readonly number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

function countWords(parts: readonly TextPart[]): number {
	return sum(parts.map((part) => countPart(part).words));
}

/** The lines that show a part; an empty paragraph has one, which holds none of its text. */
function linesOf({ lines }: Layout, { paragraph, from, to }: TextPart): PlacedLine[] {
	return (lines.get(paragraph) ?? []).filter(({ box: { line } }) => {
		if (line.start === line.end) return from <= line.start && line.start <= to;
		return line.start < to && line.end > from;
	});
}

/** How many pages show some of the parts. */
function pagesTouched(layout: Layout, parts: readonly TextPart[]): number {
	const pages = parts.flatMap((part) => linesOf(layout, part).map(({ page }) => page));
	return Math.max(1, new Set(pages).size);
}

/** Counts the selected text, or all of the document's while none is selected. */
export function wordCount(): PressWordCount {
	const layout = currentLayout();
	const selected = partsSelected(layout.document);
	const parts = selected ?? documentParts(layout.document);
	const withText = parts.filter((part) => countPart(part).characters > 0);
	const found = withText.map(countPart);
	return {
		pages: selected === undefined ? layout.pages.length : pagesTouched(layout, selected),
		words: sum(found.map(({ words }) => words)),
		characters: sum(parts.map((part) => countPart(part).characters)),
		charactersWithSpaces: sum(parts.map((part) => countPart(part).charactersWithSpaces)),
		paragraphs: withText.length,
		lines: sum(withText.map((part) => linesOf(layout, part).length)),
	};
}

/** What the status bar's word count reads. */
export function wordCountText(): string {
	const document = currentDocument();
	const count = countWords(documentParts(document));
	const selected = partsSelected(document);
	if (selected === undefined) return t("word-count.words", { count });
	return t("word-count.selected", { selected: countWords(selected), count });
}

// The command

/** Whether the document is protected against changes; one that only has its changes tracked is not. */
function isProtected(): boolean {
	const { pack, main } = currentDocument();
	const protection = findChild(settingsOf(pack, main), "w:documentProtection");
	if (protection?.attributes["w:edit"] === "trackedChanges") return false;
	return booleanAttribute(protection, "w:enforcement") ?? false;
}

export const commands: Commands = {
	[COUNT]: {
		run(args) {
			setIncludeNotes(optionalFlag(args, "includeNotes") ?? includeNotes());
			return wordCount();
		},
		disabled: isProtected,
		dialog: (typed) => ({
			includeNotes: optionalFlag(typed, "includeNotes") ?? includeNotes(),
		}),
	},
};

/** Chooses whether text boxes and notes count. */
export async function chooseNotes(session: HeadlessSession, chosen: boolean): Promise<void> {
	await runCommand(session, COUNT, { includeNotes: chosen });
}

/** Counts the words and shows the counts in the Word Count dialog. */
async function openWordCount(session: HeadlessSession): Promise<void> {
	await runCommand(session, COUNT);
	setDialogOpen(true);
}

export function closeWordCount(): void {
	setDialogOpen(false);
}

/** The item of the Review menu that opens the Word Count dialog, which the status bar's word count runs too. */
export function wordCountAction(session: HeadlessSession, state: Pick<CommandState, "disabled">) {
	const action: MenuAction = {
		label: t("word-count.title"),
		shortcuts: ["Ctrl+Shift+G", "Ctrl+Shift+R"],
		disabled: state.disabled.includes(COUNT),
		run: () => void openWordCount(session),
	};
	return action;
}
