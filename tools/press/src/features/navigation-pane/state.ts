import type { HeadlessSession, PressNavigation } from "@openware/tool-sdk/headless";
import { batch, createEffect, createSignal, onCleanup } from "solid-js";
import { anchorPlace } from "../../model/anchor-place.ts";
import { choice, optionalFlag, requiredChoice, wholeNumber } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { laidPageAt } from "../../model/cursor-page.ts";
import {
	applyEdit,
	bodySelection,
	currentDocument,
	isReadOnly,
	select,
	selection,
} from "../../model/document.ts";
import { itemsOf } from "../../model/document-items.ts";
import {
	type HeadingSide,
	headingAdded,
	headingDeleted,
	headingMoved,
	headingRange,
	headingsLevelled,
	LAST_LEVEL,
} from "../../model/edit-headings.ts";
import type { Change } from "../../model/edit-text.ts";
import { bodyHeadings, type Heading } from "../../model/headings.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import {
	hideNavigation,
	type NavigationTab,
	navigationShown,
	navigationTab,
	showNavigation,
} from "../../model/navigation.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { readingSpot } from "../../model/reading-spots.ts";
import { remembered } from "../../model/remembered.ts";
import { selectStretch } from "../../model/select-stretch.ts";
import { compareSpots, cursorAt, cursorPlace, selectionOf } from "../../model/selection.ts";
import { currentLayout } from "../../model/state.ts";
import { focusDocument } from "../../shared/focus-document.ts";
import { indexAfterKey } from "../../shared/index-after-key.ts";
import { t } from "../../text.ts";
import { gapAt } from "./logic/gap-at.ts";
import { type ListedHeading, listedHeadings } from "./logic/listed-headings.ts";
import { visibleHeadings } from "./logic/visible-headings.ts";

const PANE = "view.navigation-pane";
const GO_TO_HEADING = "outline.go-to-heading";
const GO_TO_PAGE = "view.navigation-page";
const EXPAND = "view.navigation-expand";
const LEVELS = "view.navigation-levels";
const PROMOTE = "outline.promote-heading";
const DEMOTE = "outline.demote-heading";
const MOVE = "outline.move-heading";
const ADD = "outline.new-heading";
const DELETE = "outline.delete-heading";
const SELECT = "outline.select-heading";

const TABS: readonly NavigationTab[] = ["headings", "pages", "results"];
const SIDES: readonly HeadingSide[] = ["before", "after"];

/** The keys of the headings whose lower ones the pane hides. */
const [collapsed, setCollapsed] = createSignal<ReadonlySet<string>>(new Set());

export { collapsed };

/** Starts a session whose pane is hidden, with every heading expanded. */
export function startNavigation(): void {
	batch(() => {
		hideNavigation("headings");
		setCollapsed(new Set<string>());
	});
}

/** The Navigation pane as the session's state gives it. */
export function navigationState(): PressNavigation {
	return {
		shown: navigationShown(),
		tab: navigationTab(),
		headings: bodyHeadings(currentDocument()).map(({ text, level, paragraph }) => ({
			text,
			level,
			paragraph: paragraph.number,
		})),
	};
}

// What the Headings tab lists

const listedIn = remembered((document: OpenDocument) => listedHeadings(bodyHeadings(document)));

/** The headings that the tree shows. */
export function shownHeadings(): ListedHeading[] {
	return visibleHeadings(listedIn(currentDocument()), collapsed());
}

/** The number of the last heading that starts at the cursor or before it, or 0 above the first one. */
function cursorHeading(document: OpenDocument): number {
	const selected = selection();
	const place =
		selected.kind === "objects" ? anchorPlace(document, selected) : cursorPlace(bodySelection());
	const cursor = place && readingSpot(document, place);
	if (cursor === undefined) return 0;
	const isBefore = ({ paragraph }: Heading) => {
		const spot = readingSpot(document, { in: null, paragraph: paragraph.number, offset: 0 });
		return spot !== undefined && compareSpots(spot, cursor) <= 0;
	};
	return bodyHeadings(document).findLastIndex(isBefore) + 1;
}

/** The place among some shown headings of the one that the cursor is under, or of the collapsed one that hides it; -1 without one. */
export function currentHeading(shown: readonly ListedHeading[]): number {
	const own = cursorHeading(currentDocument());
	return shown.findLastIndex(({ number }) => number <= own);
}

// The commands

/** The heading that an argument numbers. Throws when the document has none with the number. */
function headingArgument(args: Arguments, name: "heading" | "to" = "heading"): Heading {
	const number = wholeNumber(args, name);
	const heading = bodyHeadings(currentDocument())[number - 1];
	if (heading === undefined) throw new Error(t("problem.no-heading", { heading: number }));
	return heading;
}

const showPane: Command = {
	run(args) {
		const tab = choice(args, "tab", { choices: TABS, usual: navigationTab() });
		const isElsewhere = tab !== navigationTab();
		const on = optionalFlag(args, "on") ?? (isElsewhere || !navigationShown());
		if (on) showNavigation(tab);
		else hideNavigation(tab);
	},
};

const goToHeading: Command = {
	run(args) {
		const { number } = headingArgument(args).paragraph;
		select(cursorAt({ in: null, paragraph: number, offset: 0 }));
	},
};

const goToPage: Command = {
	run(args) {
		const index = wholeNumber(args, "page") - 1;
		laidPageAt(index);
		const page = itemsOf(currentLayout(), "Page")[index];
		if (page !== undefined) selectStretch(page);
	},
};

const expand: Command = {
	run(args) {
		const heading = headingArgument(args);
		const document = currentDocument();
		const listed = listedIn(document)[bodyHeadings(document).indexOf(heading)];
		if (listed === undefined) return;
		const { key } = listed;
		const on = optionalFlag(args, "on") ?? collapsed().has(key);
		const others = [...collapsed()].filter((each) => each !== key);
		setCollapsed(new Set(on ? others : [...others, key]));
	},
};

/** The lowest level that an argument shows. Throws when it holds no level. */
function levelArgument({ level }: Arguments): number {
	if (level === "all") return LAST_LEVEL;
	const isLevel = typeof level === "number" && Number.isInteger(level);
	if (isLevel && level >= 1 && level <= LAST_LEVEL) return level;
	throw new Error(t("problem.heading-level"));
}

const showLevels: Command = {
	run(args) {
		const lowest = levelArgument(args);
		const isShown = ({ level }: Pick<ListedHeading, "level">) => level <= lowest;
		const hiding = listedIn(currentDocument()).filter(({ lower }) => !lower.some(isShown));
		setCollapsed(new Set(hiding.map(({ key }) => key)));
	},
};

/** Applies a change to a heading as a step to undo, or nothing where there is none. */
function edit(name: string, change: Change | undefined, repeat: () => void): void {
	if (change !== undefined) applyEdit({ ...change, name, repeat });
}

/** The command that moves a heading and those under it some levels down, or up with a negative number. */
function levelCommand(name: () => string, by: number): Command {
	const run = (args: Arguments) => {
		const pack = headingsLevelled(currentDocument(), headingArgument(args), by);
		const change = pack && { pack, selection: selection() };
		edit(name(), change, () => run(args));
	};
	return { run, disabled: isReadOnly };
}

function moveHeading(args: Arguments): void {
	const [moved, to] = [headingArgument(args), headingArgument(args, "to")];
	const side = choice(args, "where", { choices: SIDES, usual: "before" });
	const change = headingMoved(currentDocument(), moved, to, side);
	edit(t("navigation.move"), change, () => moveHeading(args));
}

/** Where each kind of new heading goes, and what adding it is called. */
const NEW_HEADINGS = {
	before: { side: "before", lower: 0, name: () => t("navigation.new-before") },
	after: { side: "after", lower: 0, name: () => t("navigation.new-after") },
	sub: { side: "after", lower: 1, name: () => t("navigation.new-sub") },
} as const;

type NewHeading = keyof typeof NEW_HEADINGS;

function addHeading(args: Arguments): void {
	const heading = headingArgument(args);
	const where = requiredChoice<NewHeading>(args, "where", ["before", "after", "sub"]);
	const { side, lower, name } = NEW_HEADINGS[where];
	const level = Math.min(LAST_LEVEL, heading.level + lower);
	edit(name(), headingAdded(currentDocument(), heading, { side, level }), () => addHeading(args));
}

function deleteHeading(args: Arguments): void {
	const change = headingDeleted(currentDocument(), headingArgument(args));
	edit(t("navigation.delete"), change, () => deleteHeading(args));
}

const selectHeading: Command = {
	run: (args) => select(selectionOf(headingRange(currentDocument(), headingArgument(args)))),
};

export const commands: Commands = {
	[PANE]: showPane,
	[GO_TO_HEADING]: goToHeading,
	[GO_TO_PAGE]: goToPage,
	[EXPAND]: expand,
	[LEVELS]: showLevels,
	[PROMOTE]: levelCommand(() => t("navigation.promote"), -1),
	[DEMOTE]: levelCommand(() => t("navigation.demote"), 1),
	[MOVE]: { run: moveHeading, disabled: isReadOnly },
	[ADD]: { run: addHeading, disabled: isReadOnly },
	[DELETE]: { run: deleteHeading, disabled: isReadOnly },
	[SELECT]: selectHeading,
};

// The interface

/** The Navigation Pane item of the View menu. */
export function navigationAction(session: HeadlessSession): MenuAction {
	return {
		label: t("navigation.menu"),
		checked: navigationShown(),
		run: () => void runCommand(session, PANE),
	};
}

/** Shows a tab of the pane. */
export function chooseTab(session: HeadlessSession, tab: NavigationTab): void {
	void runCommand(session, PANE, { on: true, tab });
}

/** Hides the pane and goes back to the document. */
export function closePane(session: HeadlessSession): void {
	void runCommand(session, PANE, { on: false });
	focusDocument();
}

function goToHeadingNumbered(session: HeadlessSession, heading: number): void {
	void runCommand(session, GO_TO_HEADING, { heading });
}

export function goToPageNumbered(session: HeadlessSession, page: number): void {
	void runCommand(session, GO_TO_PAGE, { page });
}

/** Shows the headings below one or, with false, hides them. */
export function expandHeading(session: HeadlessSession, heading: number, on: boolean): void {
	void runCommand(session, EXPAND, { heading, on });
}

/** Drops a heading in a gap between those shown, the first one being above them all. */
function dropHeading(
	session: HeadlessSession,
	heading: number,
	{ shown, gap }: { readonly shown: readonly ListedHeading[]; readonly gap: number },
): void {
	const below = shown[gap];
	const last = shown.at(-1);
	if (below !== undefined) {
		void runCommand(session, MOVE, { heading, to: below.number, where: "before" });
	} else if (last !== undefined) {
		void runCommand(session, MOVE, { heading, to: last.number, where: "after" });
	}
}

/** What a right-click on a heading of the pane offers. What adds or selects text leaves the focus in the document. */
export function headingMenu(session: HeadlessSession, heading: number): MenuAction[] {
	const disabled = isReadOnly();
	const item = (command: string, label: string, args: Arguments = {}): MenuAction => ({
		label,
		disabled,
		run: () => void runCommand(session, command, { heading, ...args }),
	});
	const inText = ({ run, ...action }: MenuAction): MenuAction => ({
		...action,
		run: () => {
			run?.();
			focusDocument();
		},
	});
	const levels = (label: string, level: number | "all"): MenuAction => ({
		label,
		run: () => void runCommand(session, LEVELS, { level }),
	});
	const eachLevel = Array.from({ length: LAST_LEVEL }, (_, at) =>
		levels(t("navigation.level", { level: at + 1 }), at + 1),
	);
	return [
		item(PROMOTE, t("navigation.promote")),
		item(DEMOTE, t("navigation.demote")),
		inText(item(ADD, t("navigation.new-before"), { where: "before" })),
		inText(item(ADD, t("navigation.new-after"), { where: "after" })),
		inText(item(ADD, t("navigation.new-sub"), { where: "sub" })),
		item(DELETE, t("navigation.delete")),
		inText({ ...item(SELECT, t("navigation.select")), disabled: false }),
		levels(t("navigation.expand-all"), "all"),
		levels(t("navigation.collapse-all"), 1),
		{
			label: t("navigation.levels"),
			submenu: [...eachLevel, levels(t("navigation.all"), "all")],
		},
	];
}

// Moving in the tree

/** The headings that the tree shows, and the place of the one that is marked. */
interface TreePlace {
	readonly shown: readonly ListedHeading[];
	readonly current: number;
}

function goToShown(session: HeadlessSession, heading: ListedHeading | undefined): void {
	if (heading !== undefined) goToHeadingNumbered(session, heading.number);
}

/** Whether the headings below one show. */
function isOpen({ key, lower }: ListedHeading): boolean {
	return lower.length > 0 && !collapsed().has(key);
}

/** Shows the headings below the marked one, or goes to the first of them. */
function goIn(session: HeadlessSession, { shown, current }: TreePlace): void {
	const heading = shown[current];
	if (heading === undefined || heading.lower.length === 0) return;
	if (isOpen(heading)) goToShown(session, shown[current + 1]);
	else expandHeading(session, heading.number, true);
}

/** Hides the headings below the marked one, or goes to the one that it is below. */
function goOut(session: HeadlessSession, { shown, current }: TreePlace): void {
	const heading = shown[current];
	if (heading === undefined) return;
	const above = shown.slice(0, current);
	if (isOpen(heading)) expandHeading(session, heading.number, false);
	else
		goToShown(
			session,
			above.findLast(({ level }) => level < heading.level),
		);
}

/** Does what a key does in the tree, and tells whether that is anything. */
export function pressTreeKey(session: HeadlessSession, key: string, place: TreePlace): boolean {
	const next = indexAfterKey(key, place.current, place.shown.length);
	if (next !== undefined) goToShown(session, place.shown[next]);
	else if (key === "ArrowRight") goIn(session, place);
	else if (key === "ArrowLeft") goOut(session, place);
	else if (key === "Enter") focusDocument();
	else return false;
	return true;
}

// Dragging in the tree

/** How far the pointer moves with a heading pressed before it drags that, in CSS pixels. */
const DRAG_START = 4;

/** A heading that is pressed at a height of the window, and the gap between those shown that it is dragged to, once it is. */
interface Pressed {
	readonly heading: ListedHeading;
	readonly y: number;
	readonly gap?: number;
}

/** Whether the pointer has moved far enough from a press, now or before, to drag what it pressed. */
function isDragging({ y, gap }: Pressed, now: number): boolean {
	return gap !== undefined || Math.abs(now - y) >= DRAG_START;
}

/** Runs `cancel` when Escape is pressed while something is dragged. */
function cancelOnEscape(isDragged: () => boolean, cancel: () => void): void {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") cancel();
	};
	createEffect(() => {
		if (!isDragged()) return;
		document.addEventListener("keydown", onKeyDown);
		onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	});
}

/** Ends a press on a heading: drops it in the gap that it was dragged to, or goes to it. */
function endPress(
	session: HeadlessSession,
	{ heading, gap }: Pressed,
	shown: readonly ListedHeading[],
): void {
	if (gap === undefined) goToShown(session, heading);
	else dropHeading(session, heading.number, { shown, gap });
}

/** Follows the pointer from a press on a heading of the tree: it goes to the heading, or once it moves drags that to a gap. Escape ends a drag. */
export function followPress(
	session: HeadlessSession,
	{ items, shown }: { items: () => readonly Element[]; shown: () => readonly ListedHeading[] },
) {
	const [pressed, setPressed] = createSignal<Pressed | null>(null);
	const gap = () => pressed()?.gap;
	const cancel = () => setPressed(null);
	cancelOnEscape(() => gap() !== undefined, cancel);
	const press = (event: PointerEvent) => {
		const at = items().findIndex((item) => item.contains(event.target as Node));
		const heading = shown()[at];
		if (event.button === 0 && heading !== undefined) setPressed({ heading, y: event.clientY });
	};
	const move = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		const held = pressed();
		if (held === null || !isDragging(held, event.clientY)) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const rows = items().map((item) => item.getBoundingClientRect());
		setPressed({ ...held, gap: gapAt(rows, event.clientY) });
	};
	const release = () => {
		const held = pressed();
		cancel();
		if (held !== null) endPress(session, held, shown());
	};
	return { gap, press, move, release, cancel };
}
