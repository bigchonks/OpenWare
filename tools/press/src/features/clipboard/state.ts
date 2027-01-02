import type { HeadlessSession, PressPlace } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { flag, optionalText } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { type Copied, copied, setCopied } from "../../model/copied.ts";
import { copySelection } from "../../model/copy-selection.ts";
import { cutSelection } from "../../model/cut-selection.ts";
import {
	applyEdit,
	currentDocument,
	hasSelection,
	isReadOnly,
	openings,
	select,
	selection,
	setProblem,
	typingFormat,
} from "../../model/document.ts";
import { commandDrag, heldKeys } from "../../model/drag-preview.ts";
import { cleanText } from "../../model/edit-inline.ts";
import type { Change } from "../../model/edit-text.ts";
import { filesArgument } from "../../model/file-arguments.ts";
import { cursorArea, type PagePoint } from "../../model/hit-test.ts";
import { htmlLines } from "../../model/html-lines.ts";
import { markdownOf } from "../../model/markdown.ts";
import { markdownBlocks } from "../../model/markdown-document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isInside, textMoved } from "../../model/move-text.ts";
import { newDocumentPackage, withBody } from "../../model/new-document.ts";
import { openDocument } from "../../model/open-document.ts";
import { option } from "../../model/options.ts";
import { pasteOver } from "../../model/paste.ts";
import { pasteMode } from "../../model/paste-mode.ts";
import { picturesPlaced, rangeToFill } from "../../model/placed-pictures.ts";
import { placeArgument } from "../../model/places.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import { type ReadyPicture, readyPicture } from "../../model/ready-picture.ts";
import { runCopying } from "../../model/run-copying.ts";
import { cursorAt, isEmpty } from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { focusDocument } from "../../shared/focus-document.ts";
import { t } from "../../text.ts";
import { linesHtml } from "./logic/lines-html.ts";

const CUT = "edit.cut";
const COPY = "edit.copy";
const COPY_MARKDOWN = "edit.copy-markdown";
const PASTE = "edit.paste";
const PASTE_MARKDOWN = "edit.paste-markdown";
const DRAG = "text.drag";

/** Whether the user left the window since something was copied here, so that another app may have copied since. */
const [isAway, setIsAway] = createSignal(false);

/** Forgets what was copied, as a new session does. */
export function startClipboard(): void {
	setCopied(null);
	setIsAway(false);
}

function keep(copy: Copied): void {
	setCopied({ ...copy, opening: openings() });
	setIsAway(false);
}

/** Makes a change under its name in the Undo list, or only selects where it changes nothing. */
function apply(change: Change, name: string, repeat: () => void): void {
	if (change.pack === currentDocument().pack) select(change.selection);
	else applyEdit({ ...change, name, repeat });
}

// Cutting and copying

function copy(): void {
	const made = copySelection(currentDocument(), selection());
	if (made !== undefined) keep(made);
}

function cut(): void {
	const document = currentDocument();
	const made = copySelection(document, selection(), true);
	const change = made && cutSelection(document, selection(), made);
	if (made === undefined || change === undefined) return;
	keep(made);
	apply(change, t("edit.cut"), cut);
}

function hasNoText(): boolean {
	return selection().kind === "objects" || !hasSelection();
}

function copyMarkdown(): string {
	const made = copySelection(currentDocument(), selection());
	const text = made?.part === undefined ? "" : markdownOf(made.part.document);
	keep({ text });
	return text;
}

// Pasting

function pasteCopy(copy: Copied | null): void {
	if (copy === null || (copy.text === "" && copy.part === undefined) || isReadOnly()) return;
	const document = currentDocument();
	const mode = pasteMode(document, copy, copy.opening === openings());
	const change = pasteOver(document, selection(), copy, { mode, format: typingFormat() });
	if (change !== undefined) apply(change, t("edit.paste"), () => pasteCopy(copy));
}

/** Pastes pictures with the cursor after them. */
function pastePictures(pictures: readonly ReadyPicture[]): void {
	const change = picturesPlaced(pictures);
	if (change === undefined) return;
	apply(change, t("edit.paste"), () => pastePictures(pictures));
	const after = rangeToFill(currentDocument(), change.selection);
	if (after !== undefined) select(cursorAt({ ...after, offset: after.end }));
}

async function paste(args: Arguments): Promise<void> {
	const files = filesArgument(args);
	const html = optionalText(args, "html");
	const text = html === undefined ? optionalText(args, "text") : htmlLines(html);
	if (files.length === 0) {
		pasteCopy(text === undefined ? copied() : { text });
		return;
	}
	const pictures: ReadyPicture[] = [];
	// One after another, as large ones take much memory while they are read.
	for (const file of files) pictures.push(await readyPicture(file));
	pastePictures(pictures);
}

/** Pastes what a Markdown text describes, as the document that opening it as a file would give. */
function pasteMarkdown(args: Arguments): void {
	const text = optionalText(args, "text") ?? copied()?.text ?? "";
	if (text.trim() === "" || isReadOnly()) return;
	const { pack, blocks } = markdownBlocks(openDocument(newDocumentPackage()), cleanText(text));
	const document = openDocument(withBody(pack, blocks));
	const part = {
		kind: "text",
		document,
		endsInMark: false,
		isWords: false,
		unit: undefined,
	} as const;
	const look = { mode: "Use Destination Styles", format: typingFormat() } as const;
	const change = pasteOver(currentDocument(), selection(), { text, part }, look);
	if (change !== undefined) apply(change, t("edit.paste"), () => pasteMarkdown({ text }));
}

// Dragging

function drag(args: Arguments): void {
	const document = currentDocument();
	const place = placeArgument(document, args);
	moveTo(place, flag(args, "copy"));
}

/** Moves or copies the selected text to a place, and selects it there. */
function moveTo(place: PressPlace, isCopy: boolean): void {
	const selected = selection();
	if (selected.kind !== "text" || isEmpty(selected)) return;
	const change = textMoved(currentDocument(), selected, place, isCopy);
	const name = t(isCopy ? "change.copy-text" : "change.move-text");
	if (change !== undefined) apply(change, name, () => moveTo(place, isCopy));
}

function cannotDrag(): boolean {
	return isReadOnly() || selection().kind !== "text" || !hasSelection();
}

export const commands: Commands = {
	[CUT]: { run: cut, disabled: () => isReadOnly() || !hasSelection() },
	[COPY]: { run: copy, disabled: () => !hasSelection() },
	[COPY_MARKDOWN]: { run: copyMarkdown, disabled: hasNoText },
	[PASTE]: { run: paste, disabled: isReadOnly },
	[PASTE_MARKDOWN]: { run: pasteMarkdown, disabled: isReadOnly },
	[DRAG]: { run: drag, disabled: cannotDrag },
};

// The browser's clipboard

/** Notes that the user left the window, so that only the browser can tell what was copied last. */
export function noteLeaving(): void {
	setIsAway(true);
}

/** The marks of the copies that were put on the browser's clipboard, which tell them from what other apps copy. */
const marks = new WeakMap<Copied, string>();

function markOf(copy: Copied): string {
	const mark = marks.get(copy) ?? Math.random().toString(36).slice(2);
	marks.set(copy, mark);
	return mark;
}

/** Runs Cut or Copy and gives the browser what that copied. */
function copyInto(event: ClipboardEvent, session: HeadlessSession, command: string): void {
	event.preventDefault();
	const before = copied();
	// The command has copied by the time this returns, while the browser still takes what it is given.
	void runCommand(session, command);
	const copy = copied();
	if (copy === null || copy === before) return;
	event.clipboardData?.setData("text/plain", copy.text);
	event.clipboardData?.setData("text/html", linesHtml(copy.text, markOf(copy)));
}

/** Whether the browser's clipboard holds what was copied here last. */
function isOwnCopy(text: string, html: string): boolean {
	const copy = copied();
	if (copy === null) return false;
	return (
		html.includes(markOf(copy)) || (text !== "" && text.replaceAll("\r\n", "\n") === copy.text)
	);
}

async function readFiles(files: readonly File[]) {
	return Promise.all(
		files.map(async (file) => ({
			name: file.name,
			bytes: new Uint8Array(await file.arrayBuffer()),
		})),
	);
}

/** Pastes what the browser's clipboard holds: a copy made here with its formatting, and from other apps text rather than a picture of it. */
async function pasteFrom(data: DataTransfer, session: HeadlessSession): Promise<void> {
	const [text, html] = [data.getData("text/plain"), data.getData("text/html")];
	const pictures = [...data.files].filter(({ type }) => type.startsWith("image/"));
	if (isOwnCopy(text, html)) await runCommand(session, PASTE);
	else if (text !== "") await runCommand(session, PASTE, { text });
	else if (pictures.length > 0) {
		await runCommand(session, PASTE, { files: await readFiles(pictures) });
	} else if (html !== "") await runCommand(session, PASTE, { html });
}

/** What the browser's cut, copy and paste do in the document. */
export function clipboardHandlers(session: HeadlessSession) {
	return {
		onCopy: (event: ClipboardEvent) => copyInto(event, session, COPY),
		onCut: (event: ClipboardEvent) => copyInto(event, session, CUT),
		onPaste: (event: ClipboardEvent) => {
			event.preventDefault();
			if (event.clipboardData !== null) void pasteFrom(event.clipboardData, session);
		},
	};
}

/** Has the browser hand the document its cut or copy event, or runs the command alone where it does not. */
function runNatively(session: HeadlessSession, command: string, event: "cut" | "copy"): void {
	const before = copied();
	focusDocument();
	document.execCommand(event);
	if (copied() === before) void runCommand(session, command);
}

/** Pastes from a menu, where a page may not read what another app copied. Where there may be such a thing, tells how to paste it. */
function pasteFromMenu(session: HeadlessSession): void {
	if (!isAway()) void runCommand(session, PASTE);
	if (isAway() || copied() === null) setProblem(t("problem.paste"));
}

/** The items of the Edit menu, and of a right-click, that cut, copy and paste, and the keys that browsers do not all cut and copy with. */
export function clipboardActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const cutting: MenuAction = {
		...plain(CUT, t("edit.cut"), "Ctrl+X", "Shift+Delete"),
		run: () => runNatively(session, CUT, "cut"),
	};
	const copying: MenuAction = {
		...plain(COPY, t("edit.copy"), "Ctrl+C", "Ctrl+Insert"),
		run: () => runNatively(session, COPY, "copy"),
	};
	const markdown: MenuAction = {
		...plain(COPY_MARKDOWN, t("edit.copy-markdown")),
		run: () => void runCopying(session, COPY_MARKDOWN),
	};
	const pasting: MenuAction = {
		...plain(PASTE, t("edit.paste"), "Ctrl+V", "Shift+Insert"),
		run: () => pasteFromMenu(session),
	};
	const menu = [cutting, copying, markdown, pasting];
	return {
		menu,
		context: selection().kind === "objects" ? [cutting, copying, pasting] : menu,
		keys: {
			cutting: { ...cutting, shortcuts: ["Shift+Delete"] },
			copying: { ...copying, shortcuts: ["Ctrl+Insert"] },
			...(option("insertKeyPaste") ? { pasting: { ...pasting, shortcuts: ["Insert"] } } : {}),
		},
	};
}

/** Whether the pointer can move the selected text. */
function mayDrag(): boolean {
	return option("dragAndDrop") && !cannotDrag();
}

/** Where the pointer is pressed in the text, and how to find the place that it goes to. */
interface TextGrab {
	readonly place: PressPlace | undefined;
	readonly placeAt: (point: PagePoint, event: MouseEvent) => PressPlace | undefined;
}

/** Starts moving the selected text, which Ctrl copies, or returns undefined where the pointer is not pressed on it. */
export function grabText(
	session: HeadlessSession,
	pressed: MouseEvent,
	{ place, placeAt }: TextGrab,
): PointerDrag | undefined {
	const selected = selection();
	const isClick = pressed.button === 0 && pressed.detail === 1 && !pressed.shiftKey;
	if (!isClick || place === undefined || !mayDrag() || selected.kind !== "text") return undefined;
	if (!isInside(selected, place, true)) return undefined;
	let page = 0;
	let target = place;
	return commandDrag({
		session,
		command: DRAG,
		pressed,
		argumentsAt: (point, event) => {
			const to = placeAt(point, event);
			if (to === undefined) return undefined;
			page = point.page;
			target = to;
			return { ...to, copy: heldKeys(event).ctrl };
		},
		show: () => {
			const caret = cursorArea(shownLayout(), cursorAt(target));
			return { page: caret?.page ?? page, frames: [], across: undefined, down: undefined, caret };
		},
	});
}
