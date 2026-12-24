import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, onCleanup, onMount, Show } from "solid-js";
import { alignmentActions } from "../features/alignment/index.ts";
import { breakActions } from "../features/breaks/index.ts";
import { ColoursDialog, FontToolbar, fontActions } from "../features/font/index.ts";
import { formattingMarksAction, LineMarks } from "../features/formatting-marks/index.ts";
import { IndentMarkers, indentActions } from "../features/indents/index.ts";
import { pageSetupActions } from "../features/margins/index.ts";
import { HorizontalRuler, rulerAction, rulerShown } from "../features/ruler-gridlines/index.ts";
import { openSaveAs, requestSave, SaveAsDialog, savingAs } from "../features/save/index.ts";
import { PointerSurface, SelectionLayer } from "../features/selection/index.ts";
import { spacingActions } from "../features/spacing/index.ts";
import {
	askWhatToDelete,
	CellsDialog,
	changingCells,
	InsertButtons,
	tableRowActions,
} from "../features/table-rows/index.ts";
import { TableHandles, tableSelectMenu } from "../features/table-select/index.ts";
import {
	InsertTableDialog,
	insertingTable,
	isInTable,
	tableActions,
} from "../features/tables/index.ts";
import { DocumentInput } from "../features/text/index.ts";
import { ModeSelect } from "../features/track-changes/index.ts";
import { UndoButtons, undoActions } from "../features/undo/index.ts";
import {
	DocumentPages,
	type Host,
	ProblemAlert,
	requestNew,
	requestOpen,
	SaveChangesDialog,
	StatusBar,
} from "../features/workspace/index.ts";
import type { PressSessionState } from "../headless.ts";
import { documentName } from "../model/document.ts";
import type { MenuAction } from "../model/menu-action.ts";
import { MenuButton } from "../shared/ui/menu-button.tsx";
import { t } from "../text.ts";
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
	readonly marks: MenuAction;
}

/** The Format menu's items. */
function formatMenu({ font, alignment, spacing, indents, marks }: FormatActions): MenuAction[] {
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
		{ ...font.clear, label: t("font.clear-menu") },
		marks,
	];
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
	const selectAll: MenuAction = {
		label: t("edit.select-all"),
		shortcuts: ["Ctrl+A"],
		run: () => void props.session.run("select.all"),
	};
	const font = createMemo(() => fontActions(props.session, state()));
	const alignment = createMemo(() => alignmentActions(props.session, state()));
	const spacing = createMemo(() => spacingActions(props.session, state()));
	const indents = createMemo(() => indentActions(props.session, state()));
	const marks = createMemo(() => formattingMarksAction(props.session, state()));
	const breaks = createMemo(() => breakActions(props.session, state()));
	const pageSetup = createMemo(() => pageSetupActions(props.session, state()));
	const tables = createMemo(() => tableActions(props.session, state()));
	const tableSelect = tableSelectMenu(props.session);
	const tableRows = createMemo(() => tableRowActions(props.session, state()));
	const tableMenu = () => [tableSelect, ...tableRows().menu, ...tables().menu];
	const format = () =>
		formatMenu({
			font: font(),
			alignment: alignment(),
			spacing: spacing(),
			indents: indents(),
			marks: marks(),
		});
	const select: MenuAction = { label: t("edit.select"), submenu: [selectAll] };
	onMount(() => onCleanup(props.openware.files.onOffered(() => void requestOpen(host))));
	return (
		<main class="press-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<div class="press-frame__menus">
				<MenuButton label={t("menu.file")} actions={Object.values(file())} />
				<MenuButton label={t("menu.edit")} actions={[...undoing().menu, select]} />
				<MenuButton label={t("menu.insert")} actions={[breaks().insert, tables().insert]} />
				<MenuButton label={t("menu.format")} actions={format()} />
				<MenuButton label={t("menu.layout")} actions={[breaks().menu, ...pageSetup()]} />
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
			<Show when={!savingAs() && !insertingTable() && changingCells() === null}>
				<ProblemAlert />
			</Show>
			<Show when={rulerShown()}>
				<HorizontalRuler>
					<IndentMarkers session={props.session} />
				</HorizontalRuler>
			</Show>
			<div class="press-frame__workspace">
				<DocumentInput
					session={props.session}
					menu={isInTable() ? tableRows().context() : []}
					onDeleteCells={askWhatToDelete}
				>
					<PointerSurface session={props.session}>
						<DocumentPages
							layer={(page) => (
								<>
									<SelectionLayer page={page} />
									<TableHandles session={props.session} page={page} />
									<InsertButtons session={props.session} page={page} />
								</>
							)}
							lineLayer={(placed) => <LineMarks placed={placed()} />}
						/>
					</PointerSurface>
				</DocumentInput>
			</div>
			<StatusBar status={state().status} />
			<SaveChangesDialog onSave={(next) => requestSave(host, next)} />
			<SaveAsDialog host={host} />
			<ColoursDialog />
			<InsertTableDialog session={props.session} />
			<CellsDialog session={props.session} />
			<Shortcuts
				actions={[
					file(),
					undoing().run,
					{ selectAll },
					font(),
					alignment(),
					spacing(),
					indents(),
					{ marks: marks() },
					breaks().keys,
				].flatMap((each) => Object.values<MenuAction>(each))}
			/>
		</main>
	);
}
