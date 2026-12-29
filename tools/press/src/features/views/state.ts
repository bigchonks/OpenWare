import type { HeadlessSession, PressPlace, PressReading } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { choice, optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { select, selection } from "../../model/document.ts";
import { editedHeader } from "../../model/edited-header.ts";
import type { Layout } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { lineAt } from "../../model/movement.ts";
import { returnSelection } from "../../model/return-selection.ts";
import { cursorPlace } from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import {
	isReading,
	type ReadingSettings,
	readingSettings,
	resetReadingSettings,
	setIsReading,
	setReadingSettings,
	showView,
	view,
	type WorkingView,
} from "../../model/view.ts";
import { t } from "../../text.ts";

const PRINT = "view.print-layout";
const WEB = "view.web-layout";
const DRAFT = "view.draft";
const OUTLINE = "view.outline";
const READ = "view.read-mode";
const SCREEN = "view.read-screen";
const OPTIONS = "view.read-options";

export { isReading, view };

// The screens of Read Mode

/** The screen that is read: its place from 0 in the layout it was gone to in, and the start of its text, which finds it in another layout. */
interface ReadScreen {
	readonly layout: Layout;
	readonly index: number;
	readonly start: PressPlace | undefined;
}

const [readScreen, setReadScreen] = createSignal<ReadScreen | null>(null);

/** The place of the screen that is shown, from 0. */
function screenIndex(): number {
	const read = readScreen();
	const layout = shownLayout();
	if (read === null || read.layout === layout) return read?.index ?? 0;
	const line = read.start && lineAt(layout, read.start);
	return line?.page ?? Math.min(read.index, layout.pages.length - 1);
}

/** The only page that shows, by its place from 0, or undefined outside Read Mode, which shows them all. */
export function onlyPage(): number | undefined {
	return isReading() ? screenIndex() : undefined;
}

function goToScreen(index: number): void {
	const layout = shownLayout();
	const line = layout.pages[index]?.body.lines[0];
	const { block } = line?.box ?? {};
	const start = block && {
		in: block.story.where,
		paragraph: block.number,
		offset: line?.box.line.start ?? 0,
	};
	setReadScreen({ layout, index, start });
}

/** Read Mode's screen and settings, or null outside it. */
export function readingState(): PressReading | null {
	if (!isReading()) return null;
	const { pages } = shownLayout();
	return { screen: screenIndex() + 1, screens: pages.length, ...readingSettings() };
}

/** Starts a session whose Read Mode has the settings it has at first. */
export function startViews(): void {
	batch(() => {
		resetReadingSettings();
		setReadScreen(null);
	});
}

// The commands

/** Turns from a header or footer, which only Print Layout shows, to the text of the body. */
function leaveHeader(): void {
	if (editedHeader() !== undefined) select(returnSelection());
}

function viewCommand(shown: WorkingView, button?: () => string): Command {
	return {
		run: () =>
			batch(() => {
				if (shown !== "print-layout") leaveHeader();
				showView(shown);
			}),
		pressed: () => (view() === shown ? button?.() : undefined),
	};
}

/** Opens Read Mode on the screen with the cursor. */
function startReading(): void {
	if (isReading()) return;
	batch(() => {
		leaveHeader();
		setIsReading(true);
		const layout = shownLayout();
		const cursor = cursorPlace(selection());
		goToScreen((cursor && lineAt(layout, cursor)?.page) ?? 0);
	});
}

const readMode: Command = {
	run(args) {
		if (optionalFlag(args, "on") ?? true) startReading();
		else setIsReading(false);
	},
	pressed: () => (isReading() ? t("views.read-mode") : undefined),
};

/** The place, from 0, of the screen that an argument names, or undefined past the first or the last. */
function screenArgument({ to = "next" }: Arguments): number | undefined {
	const { length } = shownLayout().pages;
	if (to === "next" || to === "previous") {
		const index = screenIndex() + (to === "next" ? 1 : -1);
		return index >= 0 && index < length ? index : undefined;
	}
	if (typeof to !== "number" || !Number.isInteger(to) || to < 1 || to > length) {
		throw new Error(t("problem.screen", { count: length }));
	}
	return to - 1;
}

const goToReadScreen: Command = {
	run(args) {
		const index = screenArgument(args);
		if (index !== undefined) goToScreen(index);
	},
	disabled: () => !isReading(),
};

const COLUMN_WIDTHS = ["narrow", "default", "wide"] as const;
const PAGE_COLOURS = ["none", "sepia", "inverse"] as const;
const LAYOUTS = ["column", "paper"] as const;

const setReadOptions: Command = {
	run(args) {
		const { columnWidth, pageColour, layout } = readingSettings();
		setReadingSettings({
			columnWidth: choice(args, "columnWidth", { choices: COLUMN_WIDTHS, usual: columnWidth }),
			pageColour: choice(args, "pageColour", { choices: PAGE_COLOURS, usual: pageColour }),
			layout: choice(args, "layout", { choices: LAYOUTS, usual: layout }),
		});
	},
	disabled: () => !isReading(),
};

export const commands: Commands = {
	[PRINT]: viewCommand("print-layout", () => t("views.print-layout")),
	[WEB]: viewCommand("web-layout", () => t("views.web-layout")),
	[DRAFT]: viewCommand("draft"),
	[OUTLINE]: viewCommand("outline"),
	[READ]: readMode,
	[SCREEN]: goToReadScreen,
	[OPTIONS]: setReadOptions,
};

// The interface's actions

/** The view items of the View menu, which the status bar's buttons and the keys run too. */
export function viewActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const item = (action: MenuAction, shown: ReturnType<typeof view>) => ({
		...action,
		checked: view() === shown,
		isChoice: true,
	});
	return {
		read: item(plain(READ, t("views.read-mode")), "read-mode"),
		print: item(plain(PRINT, t("views.print-layout"), "Ctrl+Alt+P"), "print-layout"),
		web: item(plain(WEB, t("views.web-layout")), "web-layout"),
		outline: item(plain(OUTLINE, t("views.outline"), "Ctrl+Alt+O"), "outline"),
		draft: item(plain(DRAFT, t("views.draft"), "Ctrl+Alt+N"), "draft"),
	};
}

/** The submenus of Read Mode's View menu. */
export function readingMenu(session: HeadlessSession): MenuAction[] {
	const settings = readingSettings();
	const choices = <Name extends keyof ReadingSettings>(
		name: Name,
		labels: Readonly<Record<ReadingSettings[Name], string>>,
	): MenuAction[] =>
		Object.entries<string>(labels).map(([value, label]) => ({
			label,
			isChoice: true,
			checked: settings[name] === value,
			run: () => void runCommand(session, OPTIONS, { [name]: value }),
		}));
	return [
		{
			label: t("views.column-width"),
			submenu: choices("columnWidth", {
				narrow: t("views.narrow"),
				default: t("views.default"),
				wide: t("views.wide"),
			}),
		},
		{
			label: t("views.page-colour"),
			submenu: choices("pageColour", {
				none: t("views.no-colour"),
				sepia: t("views.sepia"),
				inverse: t("views.inverse"),
			}),
		},
		{
			label: t("views.layout"),
			submenu: choices("layout", { column: t("views.column"), paper: t("views.paper") }),
		},
	];
}

/** The arrows at the sides of Read Mode, disabled at the first and the last screen. */
export function screenActions(session: HeadlessSession) {
	const { screen = 1, screens = 1 } = readingState() ?? {};
	const to = (target: "previous" | "next", label: string, disabled: boolean): MenuAction => ({
		label,
		disabled,
		run: () => void readScreenBeside(session, target),
	});
	return {
		previous: to("previous", t("views.previous-screen"), screen === 1),
		next: to("next", t("views.next-screen"), screen === screens),
	};
}

/** Goes to the screen before or after the one that is read. */
export function readScreenBeside(session: HeadlessSession, to: "previous" | "next") {
	return runCommand(session, SCREEN, { to });
}

/** Closes Read Mode, which brings the view before back. */
export function closeReading(session: HeadlessSession): void {
	void runCommand(session, READ, { on: false });
}
