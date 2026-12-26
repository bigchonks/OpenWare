import type { HeadlessSession, PressRange } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { anchorPlace } from "../../model/anchor-place.ts";
import { choice, flag, requiredText } from "../../model/arguments.ts";
import {
	type Bookmark,
	bookmarksIn,
	knownBookmark,
	withBookmark,
	withoutBookmarks,
} from "../../model/bookmarks.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { acceptDialog } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { shownBookmarks } from "../../model/document-items.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { selectStretch } from "../../model/select-stretch.ts";
import { cursorPlace, rangeOf, type Selection } from "../../model/selection.ts";
import { t } from "../../text.ts";
import { isBookmarkName } from "./logic/is-bookmark-name.ts";

const ADD = "bookmark.add";
const DELETE = "bookmark.delete";
const GO_TO = "bookmark.go-to";
const LIST = "bookmark.list";

/** The most characters that a bookmark's name has. */
const LONGEST_NAME = 40;

/** What the list of bookmarks can be in the order of. */
export const ORDERS = ["Name", "Location"] as const;

/** Which bookmarks are listed, and in what order. */
export interface ListSettings {
	readonly sortBy: (typeof ORDERS)[number];
	readonly hidden: boolean;
}

/** The bookmarks whose names differ from one only in their capitals, as a name stands for one place. */
function sameNamed(document: OpenDocument, name: string): Bookmark[] {
	const lower = name.toLowerCase();
	return bookmarksIn(document).filter((each) => each.name.toLowerCase() === lower);
}

/** The text that a new bookmark marks: what is selected, or else the cursor's place or that of the selected object. */
function rangeToMark(document: OpenDocument, selected: Selection): PressRange {
	if (selected.kind === "text") return rangeOf(selected);
	const place = cursorPlace(selected) ?? anchorPlace(document, selected);
	const { in: where, paragraph, offset } = place;
	return { in: where, paragraph, start: offset, to: paragraph, end: offset };
}

/** Makes one of the feature's changes again, unless the document may not change by then. */
function repeatOf(change: (args: Arguments) => void, args: Arguments) {
	return () => {
		if (!isReadOnly()) change(args);
	};
}

function addBookmark(args: Arguments): void {
	const name = requiredText(args, "name");
	if (!isBookmarkName(name, LONGEST_NAME)) {
		throw new Error(t("problem.bookmark-name", { most: LONGEST_NAME }));
	}
	const document = currentDocument();
	const selected = selection();
	const marked = withBookmark(document, name, rangeToMark(document, selected));
	applyEdit({
		name: t("bookmarks.add-step"),
		pack: withoutBookmarks(marked, sameNamed(document, name)),
		selection: selected,
		repeat: repeatOf(addBookmark, args),
	});
}

function deleteBookmark(args: Arguments): void {
	const document = currentDocument();
	const { name } = knownBookmark(document, requiredText(args, "name"));
	applyEdit({
		name: t("bookmarks.delete-step"),
		pack: withoutBookmarks(document.pack, sameNamed(document, name)),
		selection: selection(),
		repeat: () => undefined,
	});
}

function goToBookmark(args: Arguments): void {
	selectStretch(knownBookmark(currentDocument(), requiredText(args, "name")));
}

function listSettings(args: Arguments): ListSettings {
	return {
		sortBy: choice(args, "sortBy", { choices: ORDERS, usual: "Name" }),
		hidden: flag(args, "hidden"),
	};
}

/** The names of the document's bookmarks as the dialog lists them. */
export function listedNames({ sortBy, hidden }: ListSettings): string[] {
	const document = currentDocument();
	const listed = hidden ? bookmarksIn(document) : shownBookmarks(document);
	const names = listed.map(({ name }) => name);
	return sortBy === "Name" ? names.sort((one, other) => one.localeCompare(other)) : names;
}

export const commands: Commands = {
	[ADD]: { run: addBookmark, disabled: () => isReadOnly() },
	[DELETE]: { run: deleteBookmark, disabled: () => isReadOnly() },
	[GO_TO]: { run: goToBookmark },
	[LIST]: {
		run: (args) => listedNames(listSettings(args)),
		dialog: (typed) => ({ ...listSettings(typed) }),
	},
};

// The interface

const [isBookmarking, setIsBookmarking] = createSignal(false);

/** Whether the Bookmark dialog is open. */
export { isBookmarking };

/** Closes the Bookmark dialog. */
export function closeBookmarks(): void {
	setIsBookmarking(false);
}

/** The Bookmark item of the Insert menu, which opens the dialog. */
export function bookmarkAction(): MenuAction {
	return {
		label: t("bookmarks.title"),
		shortcuts: ["Ctrl+Shift+F5"],
		run: () => setIsBookmarking(true),
	};
}

/** Marks what is selected with a name, and closes the dialog unless that cannot be one. */
export async function acceptBookmark(session: HeadlessSession, name: string): Promise<void> {
	await acceptDialog(session, ADD, { name }, closeBookmarks);
}

/** Deletes a bookmark. The dialog stays open, and `onDeleted` runs once the bookmark is gone. */
export async function dropBookmark(
	session: HeadlessSession,
	name: string,
	onDeleted: () => void,
): Promise<void> {
	await acceptDialog(session, DELETE, { name }, onDeleted);
}

/** Goes to a bookmark, and closes the dialog over it. */
export async function visitBookmark(session: HeadlessSession, name: string): Promise<void> {
	await acceptDialog(session, GO_TO, { name }, closeBookmarks);
}
