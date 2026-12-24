import type { HeadlessSession, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { optionalText } from "../../model/arguments.ts";
import { type Bookmark, bookmarkNamed, bookmarksIn, withBookmark } from "../../model/bookmarks.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { setCopied } from "../../model/copied.ts";
import {
	applyEdit,
	currentDocument,
	mode,
	select,
	selection,
	setProblem,
	typingFormat,
} from "../../model/document.ts";
import { linkObjects, linkRange, unlinkObjects, unlinkText } from "../../model/edit-links.ts";
import { type Change, replaceRange } from "../../model/edit-text.ts";
import { type Heading, headingsIn } from "../../model/headings.ts";
import { readInline } from "../../model/inline.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { offsetToX } from "../../model/lines.ts";
import { type LinkTarget, linkText } from "../../model/link-target.ts";
import { linkAt, linksIn, linksOnText, selectedLinks, selectedObjects } from "../../model/links.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import { lengthOf, paragraphAt, sameWhere } from "../../model/places.ts";
import {
	cursorAt,
	cursorPlace,
	isEmpty,
	rangeOf,
	type Selection,
	type TextSelection,
} from "../../model/selection.ts";
import { currentLayout, selectedPage } from "../../model/state.ts";
import { t } from "../../text.ts";
import { mailAddress } from "./logic/mail-address.ts";
import { mailParts } from "./logic/mail-parts.ts";
import { markName } from "./logic/mark-name.ts";
import { webAddress } from "./logic/web-address.ts";

const INSERT = "insert.link";
const OPEN = "edit.open-link";
const COPY = "edit.copy-link";
const COPY_LOCATION = "edit.copy-link-to-location";
const REMOVE = "edit.remove-link";

/** How the spec names the start of the document as a place, and the name that files give it. */
const TOP = "Top of the Document";
const TOP_MARK = "_top";

/** The characters that no address, ScreenTip or text to display holds. */
const CONTROLS = /[\p{Cc}\uFFFE\uFFFF]/gu;

/** A document that a link is put in, where the link leads, and the text it shows where none is selected. */
interface Goal {
	readonly document: OpenDocument;
	readonly address: string | null;
	readonly place: string | null;
	readonly shown: string;
}

/** The text an argument holds on one line, or undefined when it is left out or empty. */
function lineArgument(args: Arguments, name: string, control = " "): string | undefined {
	const text = optionalText(args, name)?.replace(CONTROLS, control);
	return text === undefined || text.trim() === "" ? undefined : text;
}

/** An address, which is never broken into lines nor has spaces round it. */
function addressArgument(args: Arguments, name: string): string | undefined {
	return lineArgument(args, name, "")?.trim();
}

function webGoal(document: OpenDocument, typed: string): Goal {
	const address = webAddress(typed);
	if (address === undefined) throw new Error(t("problem.link-scheme"));
	return { document, address, place: null, shown: typed };
}

function placeGoal(document: OpenDocument, name: string): Goal {
	if (name === TOP) return { document, address: null, place: TOP_MARK, shown: name };
	const bookmark = bookmarkNamed(document, name);
	if (bookmark === undefined) throw new Error(t("problem.no-bookmark", { name }));
	return { document, address: null, place: bookmark.name, shown: bookmark.name };
}

/** Whether a bookmark starts in the paragraph of a heading. */
function isOn({ paragraph }: Heading, { start }: Bookmark): boolean {
	return start.paragraph === paragraph.number && sameWhere(start.in, paragraph.story.where);
}

/** The heading that an argument names by its text or by its number. */
function findHeading(document: OpenDocument, heading: string | number): Heading {
	const headings = headingsIn(document);
	const found =
		typeof heading === "number"
			? headings[heading - 1]
			: headings.find(({ text }) => text === heading.trim());
	if (found === undefined) throw new Error(t("problem.no-heading", { heading }));
	return found;
}

/** Marks a heading with a hidden bookmark, unless it has the one named after it already. */
function headingGoal(document: OpenDocument, named: string | number): Goal {
	const heading = findHeading(document, named);
	const { text: shown, paragraph } = heading;
	const usual = markName(shown, () => false);
	const own = bookmarksIn(document).find(
		(each) => each.name.startsWith(usual) && isOn(heading, each),
	);
	if (own !== undefined) return { document, address: null, place: own.name, shown };
	const place = markName(shown, (name) => bookmarkNamed(document, name) !== undefined);
	const { number } = paragraph;
	const range = {
		...{ in: paragraph.story.where, paragraph: number, start: 0 },
		...{ to: number, end: lengthOf(paragraph) },
	};
	const marked = openDocument(withBookmark(document, place, range));
	return { document: marked, address: null, place, shown };
}

function headingArgument(args: Arguments): string | number | undefined {
	const { heading } = args;
	return typeof heading === "number" ? heading : lineArgument(args, "heading");
}

/** Where the arguments of insert.link lead. Throws a problem for a place that is not there and an address Press does not open. */
function goalOf(document: OpenDocument, args: Arguments): Goal {
	const address = addressArgument(args, "address");
	const place = lineArgument(args, "place");
	const heading = headingArgument(args);
	const email = addressArgument(args, "email");
	const subject = lineArgument(args, "subject") ?? "";
	if (address !== undefined) return webGoal(document, address);
	if (place !== undefined) return placeGoal(document, place);
	if (heading !== undefined) return headingGoal(document, heading);
	if (email === undefined) throw new Error(t("problem.no-address"));
	return { document, address: mailAddress(email, subject), place: null, shown: email };
}

/** The range that a link goes on: the selected text, or with the cursor in a link that link's. */
function rangeToLink(document: OpenDocument, selected: TextSelection): PressRange {
	const range = rangeOf(selected);
	const link = isEmpty(selected)
		? linkAt(document, { in: selected.in, ...selected.head })
		: undefined;
	return link === undefined ? range : { ...range, start: link.start, end: link.end };
}

/** The text of a range within one paragraph, or undefined for one of several. */
function textIn(document: OpenDocument, range: PressRange): string | undefined {
	if (range.paragraph !== range.to) return undefined;
	const place = { in: range.in, paragraph: range.paragraph, offset: range.start };
	const { text } = readInline(paragraphAt(document, place).element);
	return text.slice(range.start, range.end);
}

/** The text typed in place of a range before it is linked, or undefined when what is there stays. */
function textToType(
	document: OpenDocument,
	range: PressRange,
	text: string | undefined,
	{ shown }: Goal,
): string | undefined {
	const before = textIn(document, range);
	if (before === "") return text ?? shown;
	return before === undefined || text === before ? undefined : text;
}

/** Links the selected text, or types the text to display where none is or it is another one. */
function linkedText(goal: Goal, selected: TextSelection, link: LinkTarget, text?: string): Change {
	const range = rangeToLink(goal.document, selected);
	const typed = textToType(goal.document, range, text, goal);
	if (typed === undefined) {
		return { pack: linkRange(goal.document, range, link), selection: selected };
	}
	const format = isEmpty(selected) ? typingFormat() : null;
	const { pack } = replaceRange(goal.document, range, typed, format);
	const end = range.start + typed.length;
	return {
		pack: linkRange(openDocument(pack), { ...range, end }, link),
		selection: cursorAt({ in: range.in, paragraph: range.paragraph, offset: end }),
	};
}

/** What links what is selected, or undefined where nothing takes a link. */
function linkChange(goal: Goal, selected: Selection, link: LinkTarget, text?: string) {
	if (selected.kind === "cells") return undefined;
	if (selected.kind === "text") return linkedText(goal, selected, link, text);
	const objects = selectedObjects(goal.document, selected);
	return { pack: linkObjects(goal.document, objects, link), selection: selected };
}

/** Whether a link is edited in place of a new one made: with the cursor in one or an object that has one selected. */
function editsLink(document: OpenDocument, selected: Selection): boolean {
	if (selected.kind === "text" && !isEmpty(selected)) return false;
	return selected.kind !== "cells" && selectedLinks(document, selected).length > 0;
}

function insertLink(args: Arguments): void {
	const document = currentDocument();
	const selected = selection();
	const screenTip = lineArgument(args, "screenTip") ?? null;
	const text = lineArgument(args, "text");
	const goal = goalOf(document, args);
	const { address, place } = goal;
	const change = linkChange(goal, selected, { address, place, screenTip }, text);
	if (change === undefined) return;
	applyEdit({
		...change,
		name: editsLink(document, selected) ? t("links.edit") : t("links.insert"),
		repeat: () => {
			if (!takesNoLink()) insertLink(args);
		},
	});
}

/** Whether no link can go on what is selected: while Viewing, and with cells or a chart selected. */
function takesNoLink(): boolean {
	const selected = selection();
	if (mode() === "Viewing" || selected.kind === "cells") return true;
	const objects = selectedObjects(currentDocument(), selected);
	return objects.some(({ drawing }) => drawing.kind === "chart" || drawing.names === undefined);
}

/** The link at the cursor, or the first one on what is selected. */
function currentLink(): LinkTarget | undefined {
	return selectedLinks(currentDocument(), selection())[0];
}

function hasNoLink(): boolean {
	return currentLink() === undefined;
}

/** Where a bookmark starts, the start of the document for its top. */
function startOf(document: OpenDocument, name: string): PressPlace {
	const bookmark = bookmarkNamed(document, name);
	if (bookmark !== undefined) return bookmark.start;
	if (name === TOP_MARK) return { in: null, paragraph: 1, offset: 0 };
	throw new Error(t("problem.no-bookmark", { name }));
}

const open: Command = {
	run() {
		const link = currentLink();
		if (link === undefined) return undefined;
		const { address, place } = link;
		if (address !== null) {
			if (webAddress(address) !== address) throw new Error(t("problem.link-scheme"));
			return { address };
		}
		const start = startOf(currentDocument(), place ?? "");
		select(cursorAt(start));
		return { paragraph: start.paragraph, page: selectedPage(currentLayout(), selection()) };
	},
	disabled: hasNoLink,
};

const copy: Command = {
	run() {
		const link = currentLink();
		if (link === undefined) return undefined;
		const text = linkText(link);
		setCopied(text);
		return text;
	},
	disabled: hasNoLink,
};

/** The range that Copy Link to Location marks: the selected text, or all of the paragraph the cursor or the selected object is in. */
function rangeToMark(document: OpenDocument, selected: Selection): PressRange | undefined {
	if (selected.kind === "text" && !isEmpty(selected)) return rangeOf(selected);
	const cursor = cursorPlace(selected);
	const paragraph =
		cursor === undefined
			? selectedObjects(document, selected)[0]?.paragraph
			: paragraphAt(document, cursor);
	if (paragraph === undefined) return undefined;
	const { number, story } = paragraph;
	const end = lengthOf(paragraph);
	return { in: story.where, paragraph: number, start: 0, to: number, end };
}

/** A name for the bookmark of a copied location that no other has: _Link and nine digits. */
function locationName(document: OpenDocument): string {
	let name: string;
	do {
		name = `_Link${100_000_000 + Math.floor(Math.random() * 900_000_000)}`;
	} while (bookmarkNamed(document, name) !== undefined);
	return name;
}

function copyLocation(): string | undefined {
	const document = currentDocument();
	const selected = selection();
	const range = rangeToMark(document, selected);
	if (range === undefined) return undefined;
	const name = locationName(document);
	applyEdit({
		name: t("links.copy-location"),
		pack: withBookmark(document, name, range),
		selection: selected,
		repeat: () => void copyLocation(),
	});
	const text = `#${name}`;
	setCopied(text);
	return text;
}

function removeLinks(): void {
	const document = currentDocument();
	const selected = selection();
	const objects = selectedObjects(document, selected).filter(
		({ drawing }) => drawing.link !== null,
	);
	const pack =
		selected.kind === "objects"
			? unlinkObjects(document, objects)
			: unlinkText(document, linksOnText(document, selected));
	applyEdit({
		name: t("links.remove"),
		pack,
		selection: selected,
		repeat: () => {
			if (!hasNoLink()) removeLinks();
		},
	});
}

/** What the Insert Link dialog holds, by the arguments of insert.link. */
export interface LinkSettings {
	readonly address?: string;
	readonly place?: string;
	readonly heading?: number;
	readonly email?: string;
	readonly subject?: string;
	readonly text: string;
	readonly screenTip: string;
}

/** Where a link leads as the dialog's tabs have it: a heading by its number for a hidden bookmark on one. */
function goalSettings(document: OpenDocument, { address, place }: LinkTarget) {
	if (address !== null) return mailParts(address) ?? { address };
	if (place === TOP_MARK) return { place: TOP };
	const bookmark = bookmarkNamed(document, place ?? "");
	const isHidden = bookmark?.name.startsWith("_") ?? false;
	const heading = headingsIn(document).findIndex(
		(each) => bookmark !== undefined && isOn(each, bookmark),
	);
	return isHidden && heading >= 0 ? { heading: heading + 1 } : { place: place ?? "" };
}

/** What the dialog opens with: the values of the link at the cursor or on the selection, and the text that a link goes on. */
export function openingSettings(): LinkSettings {
	const document = currentDocument();
	const selected = selection();
	const link = currentLink();
	const text =
		selected.kind === "text" ? textIn(document, rangeToLink(document, selected)) : undefined;
	return {
		...(link === undefined ? {} : goalSettings(document, link)),
		text: text ?? "",
		screenTip: link?.screenTip ?? "",
	};
}

/** Whether the text to display stays as it is: with objects or several paragraphs selected. */
export function isTextFixed(): boolean {
	const selected = selection();
	if (selected.kind !== "text") return true;
	const { paragraph, to } = rangeOf(selected);
	return paragraph !== to;
}

export const commands: Commands = {
	[INSERT]: {
		run: insertLink,
		disabled: takesNoLink,
		dialog: (typed) => ({ ...openingSettings(), ...typed }),
	},
	[OPEN]: open,
	[COPY]: copy,
	[COPY_LOCATION]: { run: copyLocation, disabled: () => mode() === "Viewing" },
	[REMOVE]: { run: removeLinks, disabled: () => mode() === "Viewing" || hasNoLink() },
};

/** Whether the dialog is open, for a new link or for the one at the cursor. */
const [linking, setLinking] = createSignal<"insert" | "edit" | null>(null);

export { linking };

function openLinkDialog(): void {
	setLinking(editsLink(currentDocument(), selection()) ? "edit" : "insert");
}

/** Closes the Insert Link dialog. */
export function closeLinkDialog(): void {
	setLinking(null);
}

/** Runs one of the dialog's commands, which stays open on a problem. */
async function runAndClose(session: HeadlessSession, command: string, args?: Arguments) {
	try {
		await session.run(command, args);
		closeLinkDialog();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** Makes the link that the dialog asks for. */
export async function acceptLink(session: HeadlessSession, args: Arguments): Promise<void> {
	await runAndClose(session, INSERT, args);
}

/** Takes the link away that the dialog shows. */
export async function dropLink(session: HeadlessSession): Promise<void> {
	await runAndClose(session, REMOVE);
}

/** A place that the dialog lists, with the argument of insert.link that names it. */
export interface PlaceChoice {
	readonly label: string;
	/** How deep it stands in the tree, from 0. */
	readonly depth: number;
	readonly args: { readonly place: string } | { readonly heading: number };
}

/** The headings, each under the last one before it of a higher level. */
function headingChoices(document: OpenDocument): PlaceChoice[] {
	const above: number[] = [];
	return headingsIn(document).map(({ text, level }, at) => {
		while ((above.at(-1) ?? 0) >= level) above.pop();
		above.push(level);
		return { label: text, depth: above.length - 1, args: { heading: at + 1 } };
	});
}

/** The places in the document that a link can lead to, the hidden bookmarks left out. */
export function placeChoices() {
	const document = currentDocument();
	const bookmarks = bookmarksIn(document).filter(({ name }) => !name.startsWith("_"));
	return {
		top: { label: t("links.top"), depth: 0, args: { place: TOP } } satisfies PlaceChoice,
		headings: headingChoices(document),
		bookmarks: bookmarks.map(
			({ name }): PlaceChoice => ({ label: name, depth: 0, args: { place: name } }),
		),
	};
}

/** The address in what edit.open-link resolves with, or undefined for a place in the document. */
function addressIn(result: unknown): string | undefined {
	if (typeof result !== "object" || result === null || !("address" in result)) return undefined;
	return typeof result.address === "string" ? result.address : undefined;
}

/** The new tab that shows an address, or null when the browser does not let Press open one. */
function newTab(address: string): Window | null {
	try {
		return window.open(address, "_blank");
	} catch {
		// Firefox throws where the other browsers return null.
		return null;
	}
}

/** Opens an address in a new tab, or tells that the browser does not let Press open one. */
function openTab(address: string): void {
	const opened = newTab(address);
	if (opened === null) setProblem(t("problem.no-tab", { address }));
	else opened.opener = null;
}

/** Follows the link at the cursor or on the selected object. */
export async function followLink(session: HeadlessSession): Promise<void> {
	try {
		const address = addressIn(await session.run(OPEN));
		if (address !== undefined) openTab(address);
	} catch {
		// The alert shows the problem that the session's state now holds.
	}
}

/** Runs a command that copies a text of its own, and puts that text on the clipboard in place of the selection. */
async function runCopying(session: HeadlessSession, command: string): Promise<void> {
	const text = await session.run(command);
	if (typeof text !== "string") return;
	const onCopy = (event: ClipboardEvent) => {
		event.preventDefault();
		event.stopPropagation();
		event.clipboardData?.setData("text/plain", text);
	};
	document.addEventListener("copy", onCopy, { capture: true });
	document.execCommand("copy");
	document.removeEventListener("copy", onCopy, { capture: true });
}

/** The Link item of the Insert menu, the keys of links, and what the menu of the text holds for them. */
export function linkActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const dialog = { disabled: state.disabled.includes(INSERT), run: openLinkDialog };
	const insert: MenuAction = { label: t("links.menu"), shortcuts: ["Ctrl+K"], ...dialog };
	const open: MenuAction = {
		...plain(OPEN, t("links.open"), "Alt+Shift+F9"),
		run: () => void followLink(session),
	};
	const copying = (command: string, label: string): MenuAction => ({
		...plain(command, label),
		run: () => void runCopying(session, command),
	});
	const location = copying(COPY_LOCATION, t("links.copy-location"));
	const context = (): MenuAction[] => {
		if (hasNoLink()) return [location];
		const edit: MenuAction = { label: t("links.edit"), ...dialog };
		return [
			...[location, edit, open],
			...[copying(COPY, t("links.copy")), plain(REMOVE, t("links.remove"))],
		];
	};
	return { insert, context, keys: { insert, open } };
}

/** A part of a line that a link is on, in points from the left edge of the line's column. */
interface LinkArea {
	readonly left: number;
	readonly width: number;
	/** What the pointer shows over it. */
	readonly tip: string;
}

/** The parts of a line of text that links are on. */
export function linkAreas({ box: { block, line } }: PlacedLine): LinkArea[] {
	return linksIn(currentDocument())
		.filter((link) => link.paragraph.element === block.element)
		.filter(({ start, end }) => start < line.end && line.start < end)
		.map((link) => {
			const left = offsetToX(line, Math.max(line.start, link.start));
			const right = offsetToX(line, Math.min(line.end, link.end));
			return { left, width: right - left, tip: link.screenTip ?? linkText(link) };
		});
}
