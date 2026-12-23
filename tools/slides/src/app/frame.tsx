import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Save, SquarePlus } from "lucide-solid";
import { createMemo, createSignal, onMount } from "solid-js";
import { requestSaveAs, SaveAsDialog, saveFile } from "../features/save/index.ts";
import { runCommand, SelectionLayer } from "../features/selection/index.ts";
import { layoutsNow } from "../features/slides/index.ts";
import {
	type Host,
	LayoutPicture,
	ProblemAlert,
	requestNew,
	requestOpen,
	SaveChangesDialog,
	SlideEditor,
	StatusBar,
	startWorkspace,
} from "../features/workspace/index.ts";
import type { SlidesSessionState } from "../headless.ts";
import { currentSlide, documentName } from "../model/document.ts";
import { selectedObjects } from "../model/object-selection.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";
import { type Shortcut, Shortcuts } from "./shortcuts.tsx";
import { SlidesPane } from "./slides-pane.tsx";
import "./frame.css";

/** The actions of the File menu, by name. `isDisabled` tells whether a command does not apply now. */
function fileActions(host: Host, isDisabled: (command: string) => boolean) {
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
		run: () => void host.save(),
	};
	const saveAs: MenuAction = {
		label: t("file.save-as"),
		shortcut: "F12",
		disabled: isDisabled("save"),
		run: () => void requestSaveAs(),
	};
	return { start, open, save, saveAs };
}

/** The actions on slides, by name, as the Slide menu, the Slides toolbar and a thumbnail's menu show them. */
function slideActions({ session }: Host, isDisabled: (command: string) => boolean) {
	const action = (command: string) => ({
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
	const add = { label: t("slide.new"), shortcut: "Ctrl+M", ...action("slide.new") };
	const addWithLayout: MenuEntry = {
		label: t("slide.new-with-layout"),
		disabled: isDisabled("slide.new"),
		items: layoutsNow().map((layout) => ({
			label: layout.name,
			picture: () => <LayoutPicture layout={layout} />,
			run: () => runCommand(session, "slide.new", { layout: layout.name }),
		})),
	};
	const duplicate = {
		label: t("slide.duplicate"),
		shortcut: "Ctrl+D",
		...action("slide.duplicate"),
	};
	const remove = { label: t("slide.delete"), shortcut: "Delete", ...action("slide.delete") };
	const hide = {
		label: t("slide.hide"),
		checked: currentSlide()?.hidden ?? false,
		...action("slide.hide"),
	};
	return { add, addWithLayout, duplicate, remove, hide };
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
		save: () => saveFile(host),
	};
	const disabled = createMemo(() => new Set(props.session.state().disabled));
	const isDisabled = (command: string) => disabled().has(command);
	const files = createMemo(() => fileActions(host, isDisabled));
	const slides = createMemo(() => slideActions(host, isDisabled));
	// Which part of the workspace had the focus last, as opening a menu takes it away.
	const [inThumbnails, setInThumbnails] = createSignal(false);
	const selectAll = (): MenuAction => {
		const command = inThumbnails() ? "slide.select-all" : "select.all";
		return {
			label: t("edit.select-all"),
			shortcut: "Ctrl+A",
			disabled: isDisabled(command),
			run: () => runCommand(props.session, command),
		};
	};
	onMount(() => startWorkspace(host));
	return (
		<main class="slides-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<div class="slides-frame__menus">
				<MenuButton label={t("menu.file")} entries={Object.values(files())} />
				<MenuButton label={t("menu.edit")} entries={[selectAll()]} />
				<MenuButton label={t("menu.slide")} entries={Object.values(slides())} />
				<p class="slides-frame__document">{documentName()}</p>
			</div>
			<div class="slides-frame__toolbars">
				<div role="toolbar" aria-label={t("toolbar.quick-access")}>
					<IconButton action={files().save} icon={Save} />
				</div>
				<span class="toolbar__divider" aria-hidden="true" />
				<div role="toolbar" aria-label={t("toolbar.slides")}>
					<IconButton action={slides().add} icon={SquarePlus} />
				</div>
			</div>
			<ProblemAlert />
			<div
				class="slides-frame__workspace"
				onFocusIn={(event) => setInThumbnails(event.target.closest("[role='listbox']") !== null)}
			>
				<SlidesPane
					session={props.session}
					entries={[slides().add, slides().duplicate, slides().remove, slides().hide]}
					isDisabled={isDisabled}
				/>
				<SlideEditor
					overlay={(scale, region) => (
						<SelectionLayer session={props.session} region={region()} scale={scale()} />
					)}
				/>
			</div>
			<StatusBar />
			<SaveChangesDialog host={host} />
			<SaveAsDialog host={host} />
			<Shortcuts
				actions={[...Object.values(files()), slides().add, selectAll(), ...frameKeys(host)]}
			/>
		</main>
	);
}
