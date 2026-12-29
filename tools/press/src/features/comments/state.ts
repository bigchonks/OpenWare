import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { choice, optionalFlag, optionalText, wholeNumber } from "../../model/arguments.ts";
import { type AuthorColour, authorColour } from "../../model/author-colour.ts";
import { carrySelection } from "../../model/carry-selection.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { commentTarget, targetStart, threadBeside, threadHere } from "../../model/comment-place.ts";
import { commentsOn, threadOfText } from "../../model/commented-text.ts";
import type { CommentThread, Remark } from "../../model/comments.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	openings,
	selection,
} from "../../model/document.ts";
import {
	type CommentTarget,
	type NewRemark,
	withComment,
	withoutComments,
	withRemarkText,
	withReply,
	withResolved,
} from "../../model/edit-comments.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { readInline } from "../../model/inline.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { areaInLine } from "../../model/lines.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { lineAt } from "../../model/movement.ts";
import { notePlace } from "../../model/note-place.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { userName } from "../../model/options.ts";
import type { OfficePackage } from "../../model/package.ts";
import { blocksBetween, isInBody, objectAround, sameWhere, storyAt } from "../../model/places.ts";
import { forbidsComments } from "../../model/protection.ts";
import { chooseThread, selectThread } from "../../model/selected-thread.ts";
import { cursorAt, rangeOf, type Selection } from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import { paragraphsWithin } from "../../model/stories.ts";
import type { TextLook } from "../../model/text-look.ts";
import { isPhone } from "../../model/touch.ts";
import { authorArgument, timeNow } from "../../model/tracking.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";
import { cutText } from "./logic/cut-text.ts";

const NEW = "comment.new";
const POST = "comment.post";
const REPLY = "comment.reply";
const EDIT = "comment.edit";
const DELETE = "comment.delete";
const RESOLVE = "comment.resolve";
const SELECT = "comment.select";
const PREVIOUS = "comment.previous";
const NEXT = "comment.next";
const DELETE_SHOWN = "comment.delete-shown";
const DELETE_RESOLVED = "comment.delete-resolved";
const DELETE_ALL = "comment.delete-all";
const SHOW = "comment.show";

/** Where threads show: on cards beside the page, or in the Comments pane. */
const PLACES = ["contextual", "list"] as const;
type ShownPlace = (typeof PLACES)[number];

/** A comment box: what it was opened on, in the document as it was then. */
interface Draft {
	readonly document: OpenDocument;
	readonly selected: Selection;
	/** Which of the documents opened it is in. */
	readonly opening: number;
}

const [openDraft, setOpenDraft] = createSignal<Draft | null>(null);
/** Whether cards show beside the page. */
const [hasCards, setHasCards] = createSignal(true);
/** Where threads showed last. */
const [lastPlace, setLastPlace] = createSignal<ShownPlace>("contextual");

/** Starts a session with no comment box, whose threads show beside the page. */
export function startComments(): void {
	batch(() => {
		setOpenDraft(null);
		showIn("contextual");
	});
}

// Where threads show

/** Where threads show now, or null while only markers do. */
export function shownPlace(): ShownPlace | null {
	if (sidePane() === "comments") return "list";
	return hasCards() && !isPhone() ? "contextual" : null;
}

/** Shows threads in a place, or nowhere. A phone has no room beside the page, so they show in the pane there. */
function showIn(place: ShownPlace | null): void {
	batch(() => {
		if (place === "list" || (place !== null && isPhone())) setSidePane("comments");
		else if (sidePane() === "comments") setSidePane(null);
		setHasCards(place === "contextual");
		if (place !== null) setLastPlace(place);
	});
}

function showComments(args: Arguments): void {
	const place = choice(args, "as", { choices: PLACES, usual: undefined });
	const on = optionalFlag(args, "on") ?? (place !== undefined || shownPlace() === null);
	batch(() => {
		if (place !== undefined) setLastPlace(place);
		showIn(on ? lastPlace() : null);
	});
}

/** Whether the cursor is in a text box or a note, where nobody chooses how comments show. */
function isInBoxOrNote(): boolean {
	const selected = selection();
	if (selected.kind === "objects") return false;
	const where = selected.kind === "cells" ? selected.head : selected.in;
	return objectAround(where) !== undefined || notePlace(where) !== undefined;
}

// Which thread

/** The thread at the cursor or selected, or undefined where there is none. */
export function currentThread(): CommentThread | undefined {
	return threadHere(currentDocument(), selection());
}

/** The thread that a command names, or else the one that is selected or at the cursor. Throws when there is none. */
function threadArgument(args: Arguments): CommentThread {
	if (args.comment === undefined) {
		const here = currentThread();
		if (here === undefined) throw new Error(t("problem.no-comment-here"));
		return here;
	}
	const number = wholeNumber(args, "comment");
	const thread = currentDocument().comments[number - 1];
	if (thread === undefined) throw new Error(t("problem.no-comment", { number }));
	return thread;
}

/** The reply that a command names, or undefined for the thread itself. Throws when the thread has none with its number. */
function replyArgument(args: Arguments, { replies }: CommentThread): Remark | undefined {
	if (args.reply === undefined) return undefined;
	const number = wholeNumber(args, "reply");
	const reply = replies[number - 1];
	if (reply === undefined) throw new Error(t("problem.no-reply", { number }));
	return reply;
}

/** The text that a command gives for a comment. Throws when it is empty. */
function remarkText(args: Arguments): string {
	const text = cleanText(optionalText(args, "text") ?? "").replaceAll("\f", "\n");
	if (text.trim() === "") throw new Error(t("problem.empty-comment"));
	return text;
}

function remarkArgument(args: Arguments): NewRemark {
	const text = remarkText(args);
	return { text, author: authorArgument(args) ?? userName(), date: timeNow() };
}

// The comment box

/** What the comment box is for in the document as it is now, or undefined while none is open. */
function draftTarget(): CommentTarget | undefined {
	const draft = openDraft();
	if (draft === null || draft.opening !== openings()) return undefined;
	const document = currentDocument();
	const target = commentTarget(document, carrySelection(draft.document, document, draft.selected));
	return target !== undefined && isInBody(targetStart(target).in) ? target : undefined;
}

/** Where the text starts that the comment box is for, or undefined while none is open. */
export function draftStart() {
	const target = draftTarget();
	return target && targetStart(target);
}

export function discardDraft(): void {
	setOpenDraft(null);
}

/** Whether nobody may change the comments now. */
export function isLocked(): boolean {
	return isReadOnly() || forbidsComments();
}

function isNewDisabled(): boolean {
	if (isLocked()) return true;
	const target = commentTarget(currentDocument(), selection());
	return target === undefined || !isInBody(targetStart(target).in);
}

function startComment(): void {
	batch(() => {
		setOpenDraft({ document: currentDocument(), selected: selection(), opening: openings() });
		if (shownPlace() === null) showIn(lastPlace());
	});
}

function postComment(args: Arguments): void {
	const target = draftTarget();
	const remark = remarkArgument(args);
	if (target === undefined) return;
	const { pack, id } = withComment(currentDocument(), target, remark);
	batch(() => {
		applyEdit({
			name: t("comments.new"),
			pack,
			selection: cursorAt(targetStart(target)),
			repeat: startComment,
		});
		chooseThread(id);
		discardDraft();
	});
}

// Changing threads

/** Changes comments as one step. A cursor in the text of one goes to the text that its thread is on, as their numbers may change. */
function changeComments(name: string, pack: OfficePackage, repeat: () => void): void {
	const selected = selection();
	const where = selected.kind === "text" ? selected.in : null;
	const thread = threadOfText(currentDocument(), where);
	const next = thread === undefined ? selected : cursorAt(thread.start);
	batch(() => {
		applyEdit({ name, pack, selection: next, repeat });
		if (thread !== undefined) chooseThread(thread.first.id);
	});
}

function replyTo(args: Arguments): void {
	const thread = threadArgument(args);
	const remark = remarkArgument(args);
	if (thread.resolved) throw new Error(t("problem.resolved-comment"));
	const pack = withReply(currentDocument(), thread, remark);
	const { text } = remark;
	changeComments(t("comments.reply-to"), pack, () => replyTo({ text }));
}

function editComment(args: Arguments): void {
	const thread = threadArgument(args);
	const remark = replyArgument(args, thread) ?? thread.first;
	const text = remarkText(args);
	if (text === remark.text) return;
	const pack = withRemarkText(currentDocument(), remark, text);
	changeComments(t("comments.edit-comment"), pack, () => editComment({ text }));
}

function deleteRemarks(name: string, remarks: readonly Remark[], repeat: () => void): void {
	changeComments(name, withoutComments(currentDocument(), remarks), repeat);
}

function deleteComment(args: Arguments): void {
	const thread = threadArgument(args);
	const reply = replyArgument(args, thread);
	const gone = reply === undefined ? [thread.first, ...thread.replies] : [reply];
	deleteRemarks(t("comments.delete-comment"), gone, () => {
		if (currentThread() !== undefined) deleteComment({});
	});
}

/** Deletes every thread that `isMeant` holds of. */
function deleteThreads(name: string, isMeant: (thread: CommentThread) => boolean): void {
	const threads = currentDocument().comments.filter(isMeant);
	if (threads.length === 0) return;
	const gone = threads.flatMap(({ first, replies }) => [first, ...replies]);
	deleteRemarks(name, gone, () => deleteThreads(name, isMeant));
}

function resolveComment(args: Arguments): void {
	const thread = threadArgument(args);
	const on = optionalFlag(args, "on") ?? !thread.resolved;
	if (on === thread.resolved) return;
	const pack = withResolved(currentDocument(), thread, on);
	const name = on ? t("comments.resolve") : t("comments.reopen-comment");
	changeComments(name, pack, () => {
		if (currentThread() !== undefined) resolveComment({ on });
	});
}

function goBeside(step: 1 | -1): void {
	const thread = threadBeside(currentDocument(), selection(), step);
	if (thread !== undefined) selectThread(thread);
}

/** Whether a command has no thread to change: none is named, selected or at the cursor. */
function lacksThread(args: Arguments = {}): boolean {
	return isLocked() || (args.comment === undefined && currentThread() === undefined);
}

function hasNoComments(): boolean {
	return currentDocument().comments.length === 0;
}

function hasNoneToDelete(): boolean {
	return isLocked() || hasNoComments();
}

export const commands: Commands = {
	[NEW]: { run: startComment, disabled: isNewDisabled },
	[POST]: { run: postComment, disabled: () => isLocked() || draftTarget() === undefined },
	[REPLY]: { run: replyTo, disabled: isLocked },
	[EDIT]: { run: editComment, disabled: isLocked },
	[DELETE]: { run: deleteComment, disabled: lacksThread },
	[RESOLVE]: { run: resolveComment, disabled: lacksThread },
	[SELECT]: { run: (args) => selectThread(threadArgument(args)), disabled: isReading },
	[PREVIOUS]: { run: () => goBeside(-1), disabled: hasNoComments },
	[NEXT]: { run: () => goBeside(1), disabled: hasNoComments },
	[DELETE_SHOWN]: {
		run: () => deleteThreads(t("comments.delete-shown"), () => true),
		disabled: hasNoneToDelete,
	},
	[DELETE_RESOLVED]: {
		run: () => deleteThreads(t("comments.delete-resolved"), ({ resolved }) => resolved),
		disabled: () => isLocked() || !currentDocument().comments.some(({ resolved }) => resolved),
	},
	[DELETE_ALL]: {
		run: () => deleteThreads(t("comments.delete-all"), () => true),
		disabled: hasNoneToDelete,
	},
	[SHOW]: { run: showComments, disabled: () => isInBoxOrNote() || isReading() },
};

// What the interface runs

/** Runs a command, and tells whether it met no problem, which the alert shows. */
async function succeeds(
	session: HeadlessSession,
	command: string,
	args: Arguments,
): Promise<boolean> {
	return await session.run(command, args).then(
		() => true,
		() => false,
	);
}

/** Posts what the comment box holds. */
export function postNew(session: HeadlessSession, text: string): Promise<boolean> {
	return succeeds(session, POST, { text });
}

export function postReply(
	session: HeadlessSession,
	{ number }: CommentThread,
	text: string,
): Promise<boolean> {
	return succeeds(session, REPLY, { comment: number, text });
}

/** The place of a remark in its thread as commands name it. */
function placeOf({ number, replies }: CommentThread, remark: Remark): Arguments {
	const reply = replies.indexOf(remark) + 1;
	return reply === 0 ? { comment: number } : { comment: number, reply };
}

/** The w:id of the comment or reply whose text is edited in its card, or null. */
const [editedId, setEditedId] = createSignal<string | null>(null);
/** The thread whose Reply box is to take the focus, each time anew. */
const [replyCall, setReplyCall] = createSignal<{ readonly id: string } | null>(null);

export { replyCall };

export function isEdited({ id }: Remark): boolean {
	return editedId() === id;
}

export function closeEditor(): void {
	setEditedId(null);
}

/** Saves the edited text of a comment or reply, whose editor stays open on a problem. */
export async function saveEdit(
	session: HeadlessSession,
	thread: CommentThread,
	{ remark, text }: { remark: Remark; text: string },
): Promise<boolean> {
	const isSaved = await succeeds(session, EDIT, { ...placeOf(thread, remark), text });
	if (isSaved) closeEditor();
	return isSaved;
}

/** Selects a thread, as a click on its card does. */
export function chooseCard(session: HeadlessSession, { number }: CommentThread): void {
	void runCommand(session, SELECT, { comment: number });
}

/** What the menu of a thread's header offers. */
export function threadActions(session: HeadlessSession, thread: CommentThread): MenuAction[] {
	const { number: comment, first, resolved } = thread;
	return [
		{ label: t("comments.edit"), run: () => setEditedId(first.id) },
		{
			label: t("comments.delete-thread"),
			run: () => void runCommand(session, DELETE, { comment }),
		},
		{
			label: resolved ? t("comments.reopen") : t("comments.resolve-thread"),
			run: () => void runCommand(session, RESOLVE, { comment, on: !resolved }),
		},
	];
}

/** What the menu of a reply offers. */
export function replyActions(
	session: HeadlessSession,
	thread: CommentThread,
	reply: Remark,
): MenuAction[] {
	return [
		{ label: t("comments.edit"), run: () => setEditedId(reply.id) },
		{
			label: t("comments.delete-reply"),
			run: () => void runCommand(session, DELETE, placeOf(thread, reply)),
		},
	];
}

/** Hides the Comments pane. */
export function closeComments(session: HeadlessSession): void {
	void runCommand(session, SHOW, { on: false });
}

/** Shows threads where they showed last, from the marker of one, which is selected. */
export function showFromMarker(session: HeadlessSession, thread: CommentThread): void {
	showIn(lastPlace());
	chooseCard(session, thread);
}

/** The items of Show Comments, of which the checked one hides them. */
function showActions(session: HeadlessSession, state: CommandState): MenuAction[] {
	const names = { contextual: t("comments.contextual"), list: t("comments.list") };
	return PLACES.map((as) => {
		const checked = shownPlace() === as;
		return {
			...{ label: names[as], isChoice: true, checked },
			disabled: state.disabled.includes(SHOW),
			run: () => void runCommand(session, SHOW, checked ? { on: false } : { as }),
		};
	});
}

/** The actions for comments of the menus and keys, as the session's state has them now. */
export function commentActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const start = plain(NEW, t("comments.new"), "Ctrl+Alt+M");
	const remove = plain(DELETE, t("comments.delete-comment"));
	const resolve = (label: string): MenuAction => ({
		...plain(RESOLVE, label),
		checked: currentThread()?.resolved ?? false,
	});
	const removing: MenuAction = {
		label: t("comments.delete"),
		submenu: [
			remove,
			plain(DELETE_SHOWN, t("comments.delete-shown")),
			plain(DELETE_RESOLVED, t("comments.delete-resolved")),
			plain(DELETE_ALL, t("comments.delete-all")),
		],
	};
	const menu: MenuAction = {
		label: t("comments.menu"),
		submenu: [
			start,
			plain(PREVIOUS, t("comments.previous")),
			plain(NEXT, t("comments.next")),
			resolve(t("comments.resolve")),
			removing,
			{ label: t("comments.show"), submenu: showActions(session, state) },
		],
	};
	/** Has the card of a thread do something, once it shows and is open. */
	const onCard = (thread: CommentThread, act: () => void) => () => {
		showFromCommand();
		chooseCard(session, thread);
		act();
	};
	const context = (): MenuAction[] => {
		const thread = currentThread();
		if (thread === undefined) return [];
		const { id } = thread.first;
		return [
			{
				label: t("comments.edit-comment"),
				disabled: state.disabled.includes(EDIT),
				run: onCard(thread, () => setEditedId(id)),
			},
			{
				label: t("comments.reply-to"),
				disabled: state.disabled.includes(REPLY) || thread.resolved,
				run: onCard(thread, () => setReplyCall({ id })),
			},
			remove,
			resolve(t("comments.mark-done")),
		];
	};
	const select = plain(SELECT, t("comments.menu"), "Alt+F12");
	return {
		...{ menu, context, start },
		insert: { ...start, label: t("comments.insert") },
		keys: { start, select },
	};
}

/** Shows threads where they showed last, unless they show already. */
function showFromCommand(): void {
	if (shownPlace() === null) showIn(lastPlace());
}

// What the interface shows

/** Whether cards show beside the page now: while there are threads or a comment box is open. */
export function showsCards(): boolean {
	if (isReading() || shownPlace() !== "contextual") return false;
	return !hasNoComments() || draftTarget() !== undefined;
}

/** The w:ids that the threads are known by, in their order. */
export function threadIds(): string[] {
	return currentDocument().comments.map(({ first }) => first.id);
}

export function threadWithId(id: string): CommentThread | undefined {
	return currentDocument().comments.find(({ first }) => first.id === id);
}

export function colourOf(author: string): AuthorColour {
	return authorColour(currentDocument(), author);
}

/** The text that a thread is on, or the name of its object. */
export function quotedText({ start, end, object }: CommentThread): string {
	if (object !== null) return object;
	const document = currentDocument();
	const story = storyAt(document, start.in);
	const range = { paragraph: start.paragraph, to: end.paragraph };
	const texts = blocksBetween(story, range).flatMap((block) => {
		if (block.kind === "table") return [];
		const { text } = readInline(block.element);
		const to = block.number === end.paragraph ? end.offset : text.length;
		return [text.slice(block.number === start.paragraph ? start.offset : 0, to)];
	});
	return texts.join(" ").replaceAll("\uFFFC", "").trim();
}

/** Where a card stands beside the page: that of the first line of what its comment is on. */
export function cardPlace(id: string | null) {
	const start = id === null ? draftStart() : threadWithId(id)?.start;
	const line = start && lineAt(shownLayout(), start);
	return line && { page: line.page, top: line.top };
}

/** Characters of a comment's text that look alike, all of them selected or none. */
interface CommentPart {
	readonly start: number;
	readonly text: string;
	readonly look: TextLook;
	readonly isSelected: boolean;
}

interface CommentParagraph {
	readonly number: number;
	readonly parts: readonly CommentPart[];
	readonly length: number;
	/** The offset that the cursor is at, or undefined where it is elsewhere. */
	readonly cursor: number | undefined;
}

/** The selected stretch of a paragraph of a comment's text, and where the cursor is in it. */
function selectionIn(comment: number, paragraph: number, length: number) {
	const selected = selection();
	const nothing = { from: 0, to: 0, cursor: undefined };
	if (selected.kind !== "text" || !sameWhere(selected.in, { comment })) return nothing;
	const range = rangeOf(selected);
	const { head } = selected;
	const cursor = head.paragraph === paragraph ? head.offset : undefined;
	if (paragraph < range.paragraph || range.to < paragraph) return { ...nothing, cursor };
	return {
		from: range.paragraph === paragraph ? range.start : 0,
		to: range.to === paragraph ? range.end : length,
		cursor,
	};
}

/** The paragraphs of a thread's first comment as its card shows them. */
export function commentParagraphs({ number: comment, story }: CommentThread): CommentParagraph[] {
	const { looks } = currentDocument();
	return paragraphsWithin(story).map((block) => {
		const { length } = readInline(block.element).text;
		const { from, to, cursor } = selectionIn(comment, block.number, length);
		const parts = looks.paragraph(block).pieces.flatMap(({ start, text, look }) =>
			cutText(
				text,
				[from, to, cursor ?? 0].map((offset) => offset - start),
			).map((part) => ({
				start: start + part.start,
				text: part.text,
				look,
				isSelected: from <= start + part.start && start + part.start < to,
			})),
		);
		return { number: block.number, parts, length, cursor };
	});
}

/** What a comment shows in a line of text, in points from the left edge of the line's column. */
interface CommentArea {
	readonly colour: AuthorColour;
	readonly isCurrent: boolean;
	readonly left: number;
	readonly width: number;
}

/** The parts of a line of text that comments are on. */
export function commentAreas({ box: { block, line } }: PlacedLine): CommentArea[] {
	const current = currentThread();
	return commentsOn(currentDocument(), block).flatMap((part) => {
		const area = areaInLine(line, part);
		if (area === undefined) return [];
		const { first } = part.thread;
		const isCurrent = current?.first.id === first.id;
		return [{ ...area, colour: colourOf(first.author), isCurrent }];
	});
}

/** The threads that start in a line and show only as a marker beside it. */
export function markedThreads({ box: { block, line } }: PlacedLine): CommentThread[] {
	if (shownPlace() !== null || isReading()) return [];
	const isLast = line.ended === "paragraph";
	return commentsOn(currentDocument(), block)
		.map(({ thread }) => thread)
		.filter(({ start }) => {
			const isStart = start.paragraph === block.number && sameWhere(start.in, block.story.where);
			return isStart && line.start <= start.offset && (isLast || start.offset < line.end);
		});
}

/** Where the marker beside a line stands: right of the page's text. */
export function markerPlace({ page, left }: PlacedLine): number {
	const { width = 0, margins } = shownLayout().pages[page] ?? {};
	return width - (margins?.right ?? 0) - left;
}
