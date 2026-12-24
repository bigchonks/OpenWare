import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, onCleanup, onMount, Show } from "solid-js";
import { alignmentActions } from "../features/alignment/index.ts";
import { breakActions } from "../features/breaks/index.ts";
import { bulletActions, definingBullet } from "../features/bullets/index.ts";
import { findActions, findTab } from "../features/find/index.ts";
import { FontToolbar, fontActions } from "../features/font/index.ts";
import { formattingMarksAction } from "../features/formatting-marks/index.ts";
import { indentActions } from "../features/indents/index.ts";
import { linkActions, linking } from "../features/links/index.ts";
import { pageSetupActions } from "../features/margins/index.ts";
import { definingNumber, numberingActions } from "../features/numbering/index.ts";
import { rulerAction } from "../features/ruler-gridlines/index.ts";
import { openSaveAs, requestSave, savingAs } from "../features/save/index.ts";
import { spacingActions } from "../features/spacing/index.ts";
import { changingCells, tableRowActions } from "../features/table-rows/index.ts";
import { tableSelectMenu } from "../features/table-select/index.ts";
import { insertingTable, isInTable, tableActions } from "../features/tables/index.ts";
import { ModeSelect } from "../features/track-changes/index.ts";
import { UndoButtons, undoActions } from "../features/undo/index.ts";
import { WordCountButton, wordCountAction } from "../features/word-count/index.ts";
import {
	type Host,
	ProblemAlert,
	requestNew,
	requestOpen,
	StatusBar,
} from "../features/workspace/index.ts";
import type { PressSessionState } from "../headless.ts";
import type { CommandState } from "../model/command-actions.ts";
import { documentName } from "../model/document.ts";
import type { MenuAction } from "../model/menu-action.ts";
import { MenuButton } from "../shared/ui/menu-button.tsx";
import { t } from "../text.ts";
import { Dialogs } from "./dialogs.tsx";
import { DocumentArea } from "./document-area.tsx";
import { ParagraphToolbar } from "./paragraph-toolbar.tsx";
import { Shortcuts } from "./shortcuts.tsx";
import "./frame.css";

/** The File menu's actions. */
function fileActions(host: Host) {
	const start: MenuAction = {
		label: t("file.new"),
		shortcuts: ["Ctrl+N"],
		run: () => void requestNew(host),
	};
	const open: MenuAction = {
		label: t("file.open"),
		shortcuts: ["Ctrl+O", "Ctrl+F12", "Ctrl+Alt+F2"],
		run: () => void requestOpen(host),
	};
	const save: MenuAction = {
		label: t("file.save"),
		shortcuts: ["Ctrl+S", "Shift+F12", "Alt+Shift+F2"],
		run: () => void requestSave(host),
	};
	const saveUnder: MenuAction = {
		label: t("file.save-as"),
		shortcuts: ["F12"],
		run: () => openSaveAs(),
	};
	return { start, open, save, saveUnder };
}

/** What the Format menu is put together from. */
interface FormatActions {
	readonly font: ReturnType<typeof fontActions>;
	readonly alignment: ReturnType<typeof alignmentActions>;
	readonly spacing: readonly MenuAction[];
	readonly indents: ReturnType<typeof indentActions>;
	readonly lists: readonly MenuAction[];
	readonly marks: MenuAction;
}

/** The Format menu's items. */
function formatMenu({
	font,
	alignment,
	spacing,
	indents,
	lists,
	marks,
}: FormatActions): MenuAction[] {
	const text = [
		...[font.bold, font.italic, font.underline, font.strikethrough],
		...[font.subscript, font.superscript, font.increase, font.decrease],
		...[font.chooseColour, font.reset],
	];
	return [
		{ label: t("font.text"), submenu: text },
		{
			label: t("align.menu"),
			submenu: Object.values(alignment).map((action) => ({ ...action, isChoice: true })),
		},
		{ label: t("spacing.menu"), submenu: spacing },
		{ label: t("indents.menu"), submenu: Object.values(indents) },
		...lists,
		{ ...font.clear, label: t("font.clear-menu") },
		marks,
	];
}

/** The Format menu's items for lists. */
function listMenus(session: HeadlessSession, state: CommandState): MenuAction[] {
	return [bulletActions(session, state).menu, numberingActions(session, state).menu];
}

function selectAllAction(session: HeadlessSession): MenuAction {
	return {
		label: t("edit.select-all"),
		shortcuts: ["Ctrl+A"],
		run: () => void session.run("select.all"),
	};
}

/** Whether a dialog is open that shows the problems with its settings itself. */
function isAsking(): boolean {
	const isChanging = changingCells() !== null || linking() !== null;
	const isDefining = definingBullet() || definingNumber();
	return savingAs() || insertingTable() || isChanging || isDefining || findTab() !== null;
}

/** The whole tool, from the menu bar down to the status bar. Every command it runs goes through `session`. */
export function Frame(props: { openware: Openware; session: HeadlessSession<PressSessionState> }) {
	const host: Host = {
		get openware() {
			return props.openware;
		},
		get session() {
			return props.session;
		},
	};
	const state = createMemo(() => props.session.state());
	const file = createMemo(() => fileActions(host));
	const undoing = createMemo(() => undoActions(props.session, state()));
	const finding = createMemo(() => findActions(props.session, state()));
	const selectAll = selectAllAction(props.session);
	const font = createMemo(() => fontActions(props.session, state()));
	const alignment = createMemo(() => alignmentActions(props.session, state()));
	const spacing = createMemo(() => spacingActions(props.session, state()));
	const indents = createMemo(() => indentActions(props.session, state()));
	const marks = createMemo(() => formattingMarksAction(props.session, state()));
	const breaks = createMemo(() => breakActions(props.session, state()));
	const pageSetup = createMemo(() => pageSetupActions(props.session, state()));
	const tables = createMemo(() => tableActions(props.session, state()));
	const links = createMemo(() => linkActions(props.session, state()));
	const contextMenu = () => [...links().context(), ...(isInTable() ? tableRows().context() : [])];
	const tableSelect = tableSelectMenu(props.session);
	const tableRows = createMemo(() => tableRowActions(props.session, state()));
	const tableMenu = () => [tableSelect, ...tableRows().menu, ...tables().menu];
	const format = () =>
		formatMenu({
			font: font(),
			alignment: alignment(),
			spacing: spacing(),
			indents: indents(),
			lists: listMenus(props.session, state()),
			marks: marks(),
		});
	const wordCount = createMemo(() => wordCountAction(props.session, state()));
	const select: MenuAction = { label: t("edit.select"), submenu: [selectAll] };
	onMount(() => onCleanup(props.openware.files.onOffered(() => void requestOpen(host))));
	return (
		<main class="press-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<div class="press-frame__menus">
				<MenuButton label={t("menu.file")} actions={Object.values(file())} />
				<MenuButton
					label={t("menu.edit")}
					actions={[...undoing().menu, ...finding().menu, select]}
				/>
				<MenuButton
					label={t("menu.insert")}
					actions={[breaks().insert, tables().insert, links().insert]}
				/>
				<MenuButton label={t("menu.format")} actions={format()} />
				<MenuButton label={t("menu.layout")} actions={[breaks().menu, ...pageSetup()]} />
				<MenuButton label={t("menu.review")} actions={[wordCount()]} />
				<MenuButton label={t("menu.view")} actions={[rulerAction()]} />
				<Show when={isInTable()}>
					<MenuButton label={t("tables.menu")} actions={tableMenu()} />
				</Show>
				<p class="press-frame__document">{documentName()}</p>
			</div>
			<div class="press-frame__toolbars">
				<div role="toolbar" aria-label={t("toolbar.quick-access")}>
					<UndoButtons session={props.session} state={state()} />
				</div>
				<hr class="toolbar__divider" aria-orientation="vertical" />
				<FontToolbar session={props.session} state={state()} />
				<hr class="toolbar__divider" aria-orientation="vertical" />
				<ParagraphToolbar session={props.session} state={state()} />
				<div class="press-frame__end">
					<ModeSelect session={props.session} />
					<button
						type="button"
						class="primary"
						title={t("button.tip", { label: t("file.save"), shortcut: "Ctrl+S" })}
						onClick={() => void requestSave(host)}
					>
						{t("file.save")}
					</button>
				</div>
			</div>
			<Show when={!isAsking()}>
				<ProblemAlert />
			</Show>
			<DocumentArea session={props.session} state={state()} menu={contextMenu()} />
			<StatusBar status={state().status}>
				<WordCountButton text={state().wordCount} action={wordCount()} />
			</StatusBar>
			<Dialogs host={host} />
			<Shortcuts
				actions={[
					file(),
					undoing().run,
					finding().keys,
					{ selectAll },
					font(),
					alignment(),
					spacing(),
					indents(),
					{ marks: marks() },
					breaks().keys,
					links().keys,
					{ wordCount: wordCount() },
				].flatMap((each) => Object.values<MenuAction>(each))}
			/>
		</main>
	);
}
