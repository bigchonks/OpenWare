import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Save, SquarePlus } from "lucide-solid";
import { createMemo, createSignal, onMount } from "solid-js";
import { ColoursDialog } from "../features/font/index.ts";
import {
	LINES,
	layoutShown,
	ParagraphDialog,
	requestParagraph,
} from "../features/paragraph/index.ts";
import { requestSaveAs, SaveAsDialog, saveFile } from "../features/save/index.ts";
import { layoutsNow } from "../features/slides/index.ts";
import { focusText } from "../features/text/index.ts";
import {
	type Host,
	LayoutPicture,
	ProblemAlert,
	requestNew,
	requestOpen,
	SaveChangesDialog,
	StatusBar,
	startWorkspace,
} from "../features/workspace/index.ts";
import type { SlidesSessionState } from "../headless.ts";
import { requestColour } from "../model/colour-request.ts";
import { currentSlide, documentName } from "../model/document.ts";
import { formatsNow } from "../model/format-text.ts";
import { selectedObjects } from "../model/object-selection.ts";
import { type PaletteColour, standardPalette, themePalette } from "../model/palette.ts";
import { recentColours } from "../model/recent-colours.ts";
import { runCommand } from "../model/session.ts";
import { t } from "../text.ts";
import { EditorPane } from "./editor-pane.tsx";
import { FontToolbar } from "./font-toolbar.tsx";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";
import { ParagraphToolbar } from "./paragraph-toolbar.tsx";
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

/** The actions on characters, by name, as the Font toolbar and Format > Text show them. */
function fontActions(
	{ session }: Host,
	pressed: ReadonlySet<string>,
	isDisabled: (command: string) => boolean,
) {
	const action = (label: string, command: string, shortcut?: string) => ({
		label,
		...(shortcut === undefined ? {} : { shortcut }),
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
	const toggle = (...given: Parameters<typeof action>) => ({
		...action(...given),
		checked: pressed.has(given[0]),
	});
	return {
		bold: toggle(t("font.bold"), "text.bold", "Ctrl+B"),
		italic: toggle(t("font.italic"), "text.italic", "Ctrl+I"),
		underline: toggle(t("font.underline"), "text.underline", "Ctrl+U"),
		strikethrough: toggle(t("font.strikethrough"), "text.strikethrough"),
		increase: action(t("font.increase-size"), "text.increase-size", "Ctrl+Shift+>"),
		decrease: action(t("font.decrease-size"), "text.decrease-size", "Ctrl+Shift+<"),
	};
}

/** What Format > Font Colour and the arrow beside Font Colour offer. */
function fontColours({ session }: Host): MenuEntry[] {
	const give = (args: { colour: string; transparency?: number }) =>
		runCommand(session, "text.font-colour", args);
	const swatch = ({ name, label, hex }: PaletteColour) => ({
		label,
		hex,
		run: () => give({ colour: name }),
	});
	const recent = recentColours().map((hex) => swatch({ name: hex, label: hex, hex }));
	const request = (tool: "dialog" | "eyedropper") => {
		const current = formatsNow()[0]?.colour.hex ?? "#000000";
		requestColour({ tool, current, choose: give });
	};
	const slide = currentSlide();
	const theme = slide === undefined ? [] : themePalette(slide.colours);
	return [
		{ label: t("colour.automatic"), run: () => give({ colour: "Automatic" }) },
		{ label: t("colour.theme"), rows: theme.map((row) => row.map(swatch)) },
		{ label: t("colour.standard"), rows: [standardPalette().map(swatch)] },
		...(recent.length === 0 ? [] : [{ label: t("colour.recent"), rows: [recent] }]),
		{ label: t("colour.more"), run: () => request("dialog") },
		{ label: t("colour.eyedropper"), run: () => request("eyedropper") },
	];
}

/** The alignments, by name, as the Paragraph toolbar and Format > Alignment show them. */
function alignmentActions(
	{ session }: Host,
	pressed: ReadonlySet<string>,
	isDisabled: (command: string) => boolean,
) {
	const action = (label: string, command: string, shortcut: string): MenuAction => ({
		label,
		shortcut,
		checked: pressed.has(label),
		isChoice: true,
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
	return {
		left: action(t("paragraph.align-left"), "paragraph.align-left", "Ctrl+L"),
		centre: action(t("paragraph.align-centre"), "paragraph.align-centre", "Ctrl+E"),
		right: action(t("paragraph.align-right"), "paragraph.align-right", "Ctrl+R"),
		justify: action(t("paragraph.justify"), "paragraph.justify", "Ctrl+J"),
	};
}

/** What the Format menu offers for paragraphs, and for where their text sits in its object. */
function paragraphMenus(
	{ session }: Host,
	alignments: readonly MenuAction[],
	disabled: boolean,
): MenuEntry[] {
	const shown = layoutShown();
	const choice = (label: string, checked: boolean, run: () => void) => ({
		label,
		checked,
		isChoice: true,
		run,
	});
	const direction = (label: string, isRightToLeft: boolean) =>
		choice(label, shown.isRightToLeft === isRightToLeft, () =>
			runCommand(session, "paragraph.direction", {
				direction: isRightToLeft ? "right-to-left" : "left-to-right",
			}),
		);
	const position = (name: "top" | "middle" | "bottom") =>
		choice(t(`paragraph.${name}`), shown.position === name, () =>
			runCommand(session, "text.align-text", { position: name }),
		);
	const spacings = LINES.map((lines) =>
		choice(lines.toFixed(1), shown.lines === lines, () =>
			runCommand(session, "paragraph.line-spacing", { lines }),
		),
	);
	const directions = [
		direction(t("paragraph.left-to-right"), false),
		direction(t("paragraph.right-to-left"), true),
	];
	// The Format Shape pane, which More Options opens, is not part of Slides yet.
	const moreOptions = {
		label: t("paragraph.more-options"),
		disabled: true,
		run: () => undefined,
	};
	return [
		{ label: t("format.paragraph"), disabled, run: requestParagraph },
		{ label: t("paragraph.alignment"), disabled, items: [...alignments, ...directions] },
		{
			label: t("paragraph.align-text"),
			disabled,
			items: [position("top"), position("middle"), position("bottom"), moreOptions],
		},
		{
			label: t("paragraph.line-spacing"),
			disabled,
			items: [...spacings, { label: t("paragraph.line-spacing-options"), run: requestParagraph }],
		},
	];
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
	const state = createMemo(() => props.session.state());
	const disabled = createMemo(() => new Set(state().disabled));
	const isDisabled = (command: string) => disabled().has(command);
	const files = createMemo(() => fileActions(host, isDisabled));
	const slides = createMemo(() => slideActions(host, isDisabled));
	const font = createMemo(() => fontActions(host, new Set(state().pressed), isDisabled));
	const alignments = createMemo(() => alignmentActions(host, new Set(state().pressed), isDisabled));
	const hasNoText = () => isDisabled("text.font");
	const formats = (): MenuEntry[] => [
		{ label: t("font.text"), disabled: hasNoText(), items: Object.values(font()) },
		{ label: t("font.colour"), disabled: hasNoText(), items: fontColours(host) },
		...paragraphMenus(host, Object.values(alignments()), isDisabled("format.paragraph")),
	];
	const applyColour = (): MenuAction => ({
		label: t("font.colour"),
		disabled: hasNoText(),
		run: () => runCommand(props.session, "text.font-colour"),
	});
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
				<MenuButton label={t("menu.format")} entries={formats()} />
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
				<span class="toolbar__divider" aria-hidden="true" />
				<FontToolbar
					session={props.session}
					boxes={state().fontBoxes}
					disabled={hasNoText()}
					actions={{ ...font(), colour: applyColour() }}
					colours={fontColours(host)}
				/>
				<span class="toolbar__divider" aria-hidden="true" />
				<ParagraphToolbar actions={alignments()} />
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
				<EditorPane session={props.session} />
			</div>
			<StatusBar />
			<SaveChangesDialog host={host} />
			<SaveAsDialog host={host} />
			<ColoursDialog />
			<ParagraphDialog session={props.session} onClosed={focusText} />
			<Shortcuts
				actions={[
					...Object.values(files()),
					slides().add,
					selectAll(),
					...Object.values(font()),
					...Object.values(alignments()),
					...frameKeys(host),
				]}
			/>
		</main>
	);
}
