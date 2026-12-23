import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Redo2, Undo2 } from "lucide-solid";
import { createMemo, onCleanup, onMount, Show } from "solid-js";
import { ColoursDialog, FontToolbar, fontActions } from "../features/font/index.ts";
import { openSaveAs, requestSave, SaveAsDialog, savingAs } from "../features/save/index.ts";
import { PointerSurface, SelectionLayer } from "../features/selection/index.ts";
import { DocumentInput } from "../features/text/index.ts";
import { ModeSelect } from "../features/track-changes/index.ts";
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
import { documentName, redoNames, undoNames } from "../model/document.ts";
import type { MenuAction } from "../model/menu-action.ts";
import { IconButton } from "../shared/ui/icon-button.tsx";
import { MenuButton } from "../shared/ui/menu-button.tsx";
import { t } from "../text.ts";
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

/** The Edit menu's actions. `isDisabled` tells whether a command does not apply now. */
function editActions({ session }: Host, isDisabled: (command: string) => boolean) {
	const [undoable] = undoNames();
	const [redoable] = redoNames();
	const undo: MenuAction = {
		label: undoable === undefined ? t("edit.undo") : t("edit.undo-change", { change: undoable }),
		shortcuts: ["Ctrl+Z", "Alt+Backspace"],
		disabled: isDisabled("edit.undo"),
		run: () => void session.run("edit.undo"),
	};
	const redo: MenuAction = {
		label: redoable === undefined ? t("edit.redo") : t("edit.redo-change", { change: redoable }),
		shortcuts: ["Ctrl+Y", "Alt+Shift+Backspace"],
		disabled: isDisabled("edit.redo"),
		run: () => void session.run("edit.redo"),
	};
	const selectAll: MenuAction = {
		label: t("edit.select-all"),
		shortcuts: ["Ctrl+A"],
		run: () => void session.run("select.all"),
	};
	return { undo, redo, selectAll };
}

/** The Format menu's items. */
function formatMenu(font: ReturnType<typeof fontActions>): MenuAction[] {
	const text = [
		...[font.bold, font.italic, font.underline, font.strikethrough],
		...[font.subscript, font.superscript, font.increase, font.decrease],
		...[font.chooseColour, font.reset],
	];
	return [
		{ label: t("font.text"), submenu: text },
		{ ...font.clear, label: t("font.clear-menu") },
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
	const edit = createMemo(() => {
		const disabled = new Set(state().disabled);
		return editActions(host, (command) => disabled.has(command));
	});
	const font = createMemo(() => fontActions(props.session, state()));
	const select = (): MenuAction => ({ label: t("edit.select"), submenu: [edit().selectAll] });
	onMount(() => onCleanup(props.openware.files.onOffered(() => void requestOpen(host))));
	return (
		<main class="press-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<div class="press-frame__menus">
				<MenuButton label={t("menu.file")} actions={Object.values(file())} />
				<MenuButton label={t("menu.edit")} actions={[edit().undo, edit().redo, select()]} />
				<MenuButton label={t("menu.format")} actions={formatMenu(font())} />
				<p class="press-frame__document">{documentName()}</p>
			</div>
			<div class="press-frame__toolbars">
				<div role="toolbar" aria-label={t("toolbar.quick-access")}>
					<IconButton name={t("edit.undo")} action={edit().undo} icon={Undo2} />
					<IconButton name={t("edit.redo")} action={edit().redo} icon={Redo2} />
				</div>
				<hr class="toolbar__divider" aria-orientation="vertical" />
				<FontToolbar session={props.session} state={state()} />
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
			<Show when={!savingAs()}>
				<ProblemAlert />
			</Show>
			<div class="press-frame__workspace">
				<DocumentInput session={props.session}>
					<PointerSurface session={props.session}>
						<DocumentPages layer={(page) => <SelectionLayer page={page} />} />
					</PointerSurface>
				</DocumentInput>
			</div>
			<StatusBar status={state().status} />
			<SaveChangesDialog onSave={(next) => requestSave(host, next)} />
			<SaveAsDialog host={host} />
			<ColoursDialog />
			<Shortcuts
				actions={[file(), edit(), font()].flatMap((each) => Object.values<MenuAction>(each))}
			/>
		</main>
	);
}
