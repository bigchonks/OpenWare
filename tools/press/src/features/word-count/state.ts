import type { HeadlessSession, PressWordCount } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type CommandState, runCommand } from "../../model/command-actions.ts";
import { countParts, countWords, linesOf } from "../../model/count-parts.ts";
import { currentDocument, selection } from "../../model/document.ts";
import type { Layout } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { isProtected } from "../../model/protection.ts";
import { isEmpty } from "../../model/selection.ts";
import { currentLayout } from "../../model/state.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "../../model/stories.ts";
import { selectedParts, type TextPart, wholePart } from "../../model/text-parts.ts";
import { t } from "../../text.ts";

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

const extras = new WeakMap<OpenDocument, readonly ParagraphBlock[]>();

/** The paragraphs of the text boxes, the footnotes and the endnotes. */
function extraParagraphs(document: OpenDocument): readonly ParagraphBlock[] {
	const known = extras.get(document);
	if (known !== undefined) return known;
	const { footnote, endnote } = document.notes;
	const stories = [
		...objectStories(document),
		...[...footnote, ...endnote].map(({ story }) => story),
	];
	const paragraphs = stories.flatMap(paragraphsWithin);
	extras.set(document, paragraphs);
	return paragraphs;
}

/** All the text of a document that counts. */
function documentParts(document: OpenDocument): TextPart[] {
	const paragraphs = paragraphsWithin(document.body);
	const all = includeNotes() ? [...paragraphs, ...extraParagraphs(document)] : paragraphs;
	return all.map(wholePart);
}

/** The selected text, or undefined while none is. */
function partsSelected(document: OpenDocument): TextPart[] | undefined {
	const selected = selection();
	if (selected.kind === "text" && isEmpty(selected)) return undefined;
	const parts = selectedParts(document, selected);
	return parts.length === 0 ? undefined : parts;
}

// Counting

/** How many pages show some of the parts. */
function pagesTouched(layout: Layout, parts: readonly TextPart[]): number {
	const pages = parts.flatMap((part) => linesOf(layout, part).map(({ page }) => page));
	return Math.max(1, new Set(pages).size);
}

/** Counts the selected text, or all of the document's while none is selected. */
export function wordCount(): PressWordCount {
	const layout = currentLayout();
	const selected = partsSelected(layout.document);
	const pages = selected === undefined ? layout.pages.length : pagesTouched(layout, selected);
	return { pages, ...countParts(layout, selected ?? documentParts(layout.document)) };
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
