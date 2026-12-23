import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Save, SquarePlus } from "lucide-solid";
import { createMemo, createSignal, onMount } from "solid-js";
import { runCommand, SelectionLayer } from "../features/selection/index.ts";
import {
	type Host,
	ProblemAlert,
	requestNew,
	requestOpen,
	SaveChangesDialog,
	SlideEditor,
	StatusBar,
	saveFile,
	startWorkspace,
	ThumbnailPane,
} from "../features/workspace/index.ts";
import type { SlidesSessionState } from "../headless.ts";
import { documentName } from "../model/document.ts";
import { selectedObjects } from "../model/object-selection.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { type MenuAction, MenuButton } from "./menu-button.tsx";
import { type Shortcut, Shortcuts } from "./shortcuts.tsx";
import "./frame.css";

/** The actions of the menus and toolbars, by name. `isDisabled` tells whether a command does not apply now. */
function frameActions(host: Host, isDisabled: (command: string) => boolean) {
	const start: MenuAction = {
		label: t("file.new"),
		shortcut: "Ctrl+N",
		run: () => void requestNew(host),
	};
	const open: MenuAction = {
		label: t("file.open"),
		shortcut: "Ctrl+O",
		run: () => void requestOpen(host),
	};
	const save: MenuAction = {
		label: t("file.save"),
		shortcut: "Ctrl+S",
		disabled: isDisabled("save"),
		run: () => void saveFile(host),
	};
	const newSlide: MenuAction = {
		label: t("slide.new"),
		shortcut: "Ctrl+M",
		disabled: isDisabled("slide.new"),
		run: () => void host.session.run("slide.new"),
	};
	return { start, open, save, newSlide };
}

/** The keys of the frame that no menu shows: moving between slides, and editing the selected object's text. */
function frameKeys({ session }: Host): Shortcut[] {
	return [
		{ shortcut: "PageDown", run: () => runCommand(session, "slide.next") },
		{ shortcut: "PageUp", run: () => runCommand(session, "slide.previous") },
		{
			shortcut: "F2",
			disabled: selectedObjects().length !== 1,
			run: () => runCommand(session, "text.edit"),
		},
	];
}

/** The whole tool, from the menu bar down to the status bar. Every command it runs goes through `session`. */
export function Frame(props: { openware: Openware; session: HeadlessSession<SlidesSessionState> }) {
	const host: Host = {
		get openware() {
			return props.openware;
		},
		get session() {
			return props.session;
		},
	};
	const disabled = createMemo(() => new Set(props.session.state().disabled));
	const actions = createMemo(() => frameActions(host, (command) => disabled().has(command)));
	// Which part of the workspace had the focus last, as opening a menu takes it away.
	const [inThumbnails, setInThumbnails] = createSignal(false);
	const selectAll = (): MenuAction => {
		const command = inThumbnails() ? "slide.select-all" : "select.all";
		return {
			label: t("edit.select-all"),
			shortcut: "Ctrl+A",
			disabled: disabled().has(command),
			run: () => runCommand(props.session, command),
		};
	};
	onMount(() => startWorkspace(host));
	return (
		<main class="slides-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<div class="slides-frame__menus">
				<MenuButton
					label={t("menu.file")}
					actions={[actions().start, actions().open, actions().save]}
				/>
				<MenuButton label={t("menu.edit")} actions={[selectAll()]} />
				<MenuButton label={t("menu.slide")} actions={[actions().newSlide]} />
				<p class="slides-frame__document">{documentName()}</p>
			</div>
			<div class="slides-frame__toolbars">
				<div role="toolbar" aria-label={t("toolbar.quick-access")}>
					<IconButton action={actions().save} icon={Save} />
				</div>
				<span class="toolbar__divider" aria-hidden="true" />
				<div role="toolbar" aria-label={t("toolbar.slides")}>
					<IconButton action={actions().newSlide} icon={SquarePlus} />
				</div>
			</div>
			<ProblemAlert />
			<div
				class="slides-frame__workspace"
				onFocusIn={(event) => setInThumbnails(event.target.closest("[role='listbox']") !== null)}
			>
				<ThumbnailPane session={props.session} />
				<SlideEditor
					overlay={(scale, region) => (
						<SelectionLayer session={props.session} region={region()} scale={scale()} />
					)}
				/>
			</div>
			<StatusBar />
			<SaveChangesDialog host={host} />
			<Shortcuts actions={[...Object.values(actions()), selectAll(), ...frameKeys(host)]} />
		</main>
	);
}
