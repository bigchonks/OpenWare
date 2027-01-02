import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { LayoutTemplate, SquarePlus } from "lucide-solid";
import {
	type ComponentProps,
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	onMount,
	Show,
} from "solid-js";
import { accessibilityStatus } from "../features/accessibility/index.ts";
import {
	animationChoices,
	animationOptions,
	EffectDialogs,
	effectDialogs,
	isWithoutEffect,
	shownTiming,
} from "../features/animations/index.ts";
import {
	backgroundColour,
	backgroundFill,
	setBackgroundColour,
	setBackgroundTexture,
} from "../features/background/index.ts";
import {
	AUTOMATIC,
	BulletsDialog,
	bulletsDialog,
	galleryStyles,
	shownList,
} from "../features/bullets/index.ts";
import { pointTarget } from "../features/change-shape/index.ts";
import { copyFromMenu, pasteFromMenu } from "../features/clipboard/index.ts";
import { CROP_SHAPES, RATIOS } from "../features/crop/index.ts";
import { defaultKind } from "../features/default-shape/index.ts";
import { ExportPdfDialog, openExportPdf } from "../features/export-pdf/index.ts";
import { fillShown } from "../features/fill/index.ts";
import {
	gradientPreview,
	presetPreview,
	requestFillPicture,
	shapeFill,
	TexturePicture,
} from "../features/fill-effects/index.ts";
import { FindDialog, openFind } from "../features/find/index.ts";
import { ColoursDialog } from "../features/font/index.ts";
import {
	CHARACTER_SPACINGS,
	FontDialog,
	openFontDialog,
	spacingShown,
} from "../features/font-dialog/index.ts";
import {
	dateTimeDialog,
	FooterDialogs,
	headerFooterDialog,
} from "../features/header-footer/index.ts";
import { HIGHLIGHTS, NO_COLOUR } from "../features/highlight/index.ts";
import {
	copyLinkAddress,
	followLink,
	hasLink,
	InsertLinkDialog,
	linkAddress,
	linkDialog,
} from "../features/links/index.ts";
import { NewPresentationDialog, newFromDialog } from "../features/new-from/index.ts";
import { focusNotes } from "../features/notes/index.ts";
import {
	ARROW_STYLES,
	choicesOf,
	LinePicture,
	outlineShown,
	WEIGHTS,
} from "../features/outline/index.ts";
import { DemoteDialog, demoteInOutline } from "../features/outline-view/index.ts";
import {
	LINES,
	layoutShown,
	ParagraphDialog,
	paragraphDialog,
} from "../features/paragraph/index.ts";
import {
	type AdjustmentSectionName,
	adjustmentPreview,
	adjustmentsShown,
	PRESET_VALUES,
	recolourPreview,
	recolourShown,
	setPickingColour,
} from "../features/picture-adjust/index.ts";
import {
	borderArguments,
	effectPreview,
	PICTURE_EFFECTS,
	type PictureEffectName,
	pictureEffectShown,
	softEdgesName,
	stylePreview,
} from "../features/picture-styles/index.ts";
import { requestChange, requestPictures, takeOfferedPictures } from "../features/pictures/index.ts";
import { openPrint, PrintDialog } from "../features/print/index.ts";
import { PropertiesDialog, propertiesDialog } from "../features/properties/index.ts";
import { GridDialog, gridDialog } from "../features/ruler-grid/index.ts";
import { requestSaveAs, SaveAsDialog, saveFile } from "../features/save/index.ts";
import { addAndRename, openRename, RenameSectionDialog } from "../features/sections/index.ts";
import { hasSlidesToSend, requestSend, SendProgressDialog } from "../features/send-to/index.ts";
import { EFFECT_KINDS, EffectPicture, effectShown } from "../features/shape-effects/index.ts";
import {
	type ShapeStyle,
	StylePicture,
	shownStyle,
	styleGroups,
} from "../features/shape-styles/index.ts";
import { ShapePicture } from "../features/shapes/index.ts";
import { enteredSlide, isShowing, SlideShow } from "../features/show/index.ts";
import {
	menuSizes,
	SlideSizeDialog,
	scalingSession,
	slideSizeDialog,
} from "../features/slide-size/index.ts";
import { layoutsNow } from "../features/slides/index.ts";
import { InsertSymbolDialog, symbolDialog } from "../features/symbols/index.ts";
import {
	ALIGNMENT_NAMES,
	ANCHOR_NAMES,
	CELL_MARGINS,
	cellLayoutShown,
	MARGIN_NAMES,
} from "../features/table-cells/index.ts";
import {
	BevelPicture,
	BorderPicture,
	bevelShown,
	CELL_BEVELS,
	hasOption,
	STYLE_OPTIONS,
	shadingShown,
	styleShown,
	type TableEffect,
	TableStylePicture,
	tableEffectShown,
} from "../features/table-design/index.ts";
import { splitDialog, USUAL_SPLIT } from "../features/table-layout/index.ts";
import { NEW_TABLE, TableSizeDialog, tableDialog } from "../features/tables/index.ts";
import { focusText } from "../features/text/index.ts";
import { LETTER_CASES } from "../features/text-case/index.ts";
import {
	columnsDialog,
	TextLayoutDialogs,
	tabsDialog,
	textLayoutShown,
} from "../features/text-layout/index.ts";
import {
	ColourSchemePicture,
	colourChoices,
	EffectSchemePicture,
	effectChoices,
	FontSchemePicture,
	fontChoices,
	ThemeColoursDialog,
	ThemeFontsDialog,
	themeColoursDialog,
	themeFontsDialog,
} from "../features/theme-schemes/index.ts";
import { ThemePicture, themeChoices, variantChoices } from "../features/themes/index.ts";
import { TimingDialog, timingDialog } from "../features/transition-timing/index.ts";
import {
	optionChoices,
	playSound,
	stopSound,
	TransitionStage,
	transitionChoices,
	unlistedTransition,
} from "../features/transitions/index.ts";
import {
	type Host,
	LayoutPicture,
	ObjectPicture,
	ProblemAlert,
	requestNew,
	requestOpen,
	SaveChangesDialog,
	SlideView,
	StatusBar,
	startWorkspace,
} from "../features/workspace/index.ts";
import { ZoomDialog, zoomDialog } from "../features/zoom/index.ts";
import type { SlidesSessionState } from "../headless.ts";
import { BORDER_NAMES } from "../model/cell-borders.ts";
import { chosenShape, recentShapes } from "../model/chosen-shape.ts";
import { type ChosenColour, type ColourRequest, requestColour } from "../model/colour-request.ts";
import type { Arguments } from "../model/command.ts";
import { currentSlide, documentName, notesSelection, sections } from "../model/document.ts";
import { pointedShape } from "../model/edited-points.ts";
import { type EffectGallery, type EffectName, SOFT_EDGES } from "../model/effect-galleries.ts";
import { EFFECT_CLASSES } from "../model/effect-gallery.ts";
import { effectLabel } from "../model/effect-label.ts";
import type { EffectPreset } from "../model/effect-preset.ts";
import { type DrawnFill, NO_FILL } from "../model/fill.ts";
import type { FillEditor } from "../model/fill-editor.ts";
import { formatsNow } from "../model/format-text.ts";
import { PRESET_ACCENTS, PRESET_KINDS, presetName } from "../model/gradient-settings.ts";
import { VARIATION_NAMES } from "../model/gradient-variations.ts";
import { undone } from "../model/history.ts";
import type { GivenLineSettings } from "../model/line-settings.ts";
import { THEME_COLOURS } from "../model/named-colour.ts";
import {
	croppedPicture,
	editedText,
	selectedObjects,
	selectedPictures,
	selectedShapes,
	selectedTables,
} from "../model/object-selection.ts";
import type { DrawnObject } from "../model/objects.ts";
import { isPainting } from "../model/painter.ts";
import {
	type PaletteColour,
	shownColour,
	standardPalette,
	themePalette,
} from "../model/palette.ts";
import { watchPhoneLayout } from "../model/phone-layout.ts";
import { PICTURE_STYLES } from "../model/picture-styles.ts";
import { recentColours } from "../model/recent-colours.ts";
import { RECOLOURS, type RecolourChoice } from "../model/recolour.ts";
import { runCommand } from "../model/session.ts";
import { AREA_SHAPES, GALLERY, galleryName, type ShapeId } from "../model/shape-gallery.ts";
import { hasGridlines, hasRulers, shownGuides, smartGuides } from "../model/slide-aids.ts";
import { START_NAMES } from "../model/start-names.ts";
import { STYLE_GROUPS } from "../model/table-styles.ts";
import {
	gridlines,
	PEN_STYLE_NAMES,
	PEN_STYLES,
	PEN_WEIGHTS,
	tableTools,
} from "../model/table-tools.ts";
import { openTaskPane, type PaneSectionName, taskPane } from "../model/task-pane.ts";
import { DIRECTION_NAMES } from "../model/text-direction.ts";
import { TEXTURE_NAMES } from "../model/textures.ts";
import { type View, view } from "../model/view.ts";
import { shownParts } from "../model/window-parts.ts";
import { lengthUnit } from "../shared/length-unit.ts";
import { GradientPicture } from "../shared/ui/gradient-picture.tsx";
import type { Swatch } from "../shared/ui/swatch-grid.tsx";
import { t } from "../text.ts";
import { DrawingToolbar } from "./drawing-toolbar.tsx";
import type { ClipboardActions, OrderActions } from "./editor-pane.tsx";
import { FontToolbar } from "./font-toolbar.tsx";
import type { BackgroundMenus } from "./format-background-pane.tsx";
import type { PaneMenus } from "./format-shape-pane.tsx";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry, Submenu } from "./menu-list.tsx";
import { ParagraphToolbar } from "./paragraph-toolbar.tsx";
import { type HistoryActions, QuickAccess } from "./quick-access.tsx";
import { SelectSeveral } from "./select-several.tsx";
import { type Shortcut, Shortcuts } from "./shortcuts.tsx";
import { ShowControls } from "./show-controls.tsx";
import { ViewButtons } from "./view-buttons.tsx";
import { Workspace } from "./workspace.tsx";
import { ZoomControls } from "./zoom-controls.tsx";
import "./frame.css";

/** The actions of the File menu, by name. `isDisabled` tells whether a command does not apply now. */
function fileActions(host: Host, isDisabled: (command: string) => boolean) {
	const start: MenuAction = {
		label: t("file.new"),
		shortcut: "Ctrl+N",
		run: () => requestNew(host),
	};
	const startFrom: MenuAction = {
		label: t("file.new-from-template"),
		run: newFromDialog.open,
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
	return { start, startFrom, open, save, saveAs };
}

/** The types of file that the File menu sends the presentation to another app as. */
function sendMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	return {
		label: t("file.send-to"),
		disabled: isDisabled("file.send-to"),
		items: [
			{ label: t("file.send-presentation"), run: () => void requestSend(host, "pptx") },
			{
				label: t("file.send-pdf"),
				disabled: !hasSlidesToSend(),
				run: () => void requestSend(host, "pdf"),
			},
		],
	};
}

/** The files of other types that the File menu exports the presentation to. */
function exportMenu(isDisabled: (command: string) => boolean): Submenu {
	return {
		label: t("file.export"),
		disabled: isDisabled("save"),
		items: [
			{ label: t("file.export-pdf"), run: openExportPdf },
			unavailable(t("file.export-png")),
			unavailable(t("file.export-jpeg")),
			unavailable(t("file.export-gif")),
		],
	};
}

/** The action that opens the Print dialog. */
function printAction(isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("file.print"),
		shortcut: "Ctrl+P",
		disabled: isDisabled("file.print"),
		run: openPrint,
	};
}

/** The action that opens the Properties dialog. */
function propertiesAction(isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("file.properties"),
		disabled: isDisabled("file.properties"),
		run: propertiesDialog.open,
	};
}

/** What the File menu offers. */
function fileMenu(
	host: Host,
	{ files, print }: { files: ReturnType<typeof fileActions>; print: MenuAction },
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	return [
		...Object.values(files),
		sendMenu(host, isDisabled),
		exportMenu(isDisabled),
		print,
		propertiesAction(isDisabled),
	];
}

/** Makes the part of an action that runs a command without arguments, disabled while the command is. */
function commandRunner({ session }: Host, isDisabled: (command: string) => boolean) {
	return (command: string) => ({
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
}

/** The layouts of the current slide's master, each running `command` with it. */
function layoutItems({ session }: Host, command: "slide.new" | "slide.layout"): MenuAction[] {
	return layoutsNow().map((layout) => ({
		label: layout.name,
		picture: () => <LayoutPicture layout={layout} />,
		run: () => runCommand(session, command, { layout: layout.name }),
	}));
}

/** The action that starts a section at the first selected slide and asks for its name. */
function addSectionAction({ session }: Host, isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("section.add"),
		disabled: isDisabled("section.add"),
		run: () => void addAndRename(session),
	};
}

/** The actions that the Slide menu and the menu of a section's header share, by name: those on the section at `position`, or else on the current slide's, and those on all of them. */
function sectionActions(host: Host, isDisabled: (command: string) => boolean, position?: number) {
	const action = commandRunner(host, isDisabled);
	const args = position === undefined ? {} : { section: position };
	const onSection = (label: string, command: string): MenuAction => ({
		label,
		disabled: isDisabled(command),
		run: () => runCommand(host.session, command, args),
	});
	const rename: MenuAction = {
		label: t("section.rename"),
		disabled: isDisabled("section.rename"),
		run: () => openRename(position),
	};
	return {
		onSection,
		rename,
		remove: onSection(t("section.remove"), "section.remove"),
		removeAll: { label: t("section.remove-all"), ...action("section.remove-all") },
		collapseAll: { label: t("section.collapse-all"), ...action("section.collapse-all") },
		expandAll: { label: t("section.expand-all"), ...action("section.expand-all") },
	};
}

/** What Slide > Section offers. */
function sectionMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	const { rename, remove, removeAll, collapseAll, expandAll } = sectionActions(host, isDisabled);
	return {
		label: t("section.title"),
		disabled: isDisabled("section.add") && isDisabled("section.remove-all"),
		items: [addSectionAction(host, isDisabled), rename, remove, removeAll, collapseAll, expandAll],
	};
}

/** What a right-click on the header of the section at `position` offers. */
function sectionHeaderMenu(
	host: Host,
	isDisabled: (command: string) => boolean,
	position: number,
): MenuEntry[] {
	const { onSection, ...actions } = sectionActions(host, isDisabled, position);
	const { rename, remove, removeAll, collapseAll, expandAll } = actions;
	const moveUp = onSection(t("section.move-up"), "section.move-up");
	const moveDown = onSection(t("section.move-down"), "section.move-down");
	return [
		rename,
		remove,
		onSection(t("section.remove-with-slides"), "section.remove-with-slides"),
		removeAll,
		{ ...moveUp, disabled: moveUp.disabled || position === 1 },
		{ ...moveDown, disabled: moveDown.disabled || position === sections().length },
		collapseAll,
		expandAll,
	];
}

/** The actions on slides, by name, as the Slide menu, the Slides toolbar and a thumbnail's menu show them. */
function slideActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	const add = { label: t("slide.new"), shortcut: "Ctrl+M", ...action("slide.new") };
	const addWithLayout: MenuEntry = {
		label: t("slide.new-with-layout"),
		disabled: isDisabled("slide.new"),
		items: layoutItems(host, "slide.new"),
	};
	const layout: Submenu = {
		label: t("slide.layout"),
		disabled: isDisabled("slide.layout"),
		items: layoutItems(host, "slide.layout").map((item) => ({
			...item,
			isChoice: true,
			checked: item.label === currentSlide()?.layout.name,
		})),
	};
	const reset = { label: t("slide.reset"), ...action("slide.reset") };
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
	return { add, addWithLayout, duplicate, remove, hide, layout, reset };
}

/** What a right-click on a thumbnail offers after Cut, Copy and Paste. */
function thumbnailMenu(
	host: Host,
	{ add, duplicate, remove, hide }: ReturnType<typeof slideActions>,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	return [add, duplicate, remove, addSectionAction(host, isDisabled), hide];
}

/** What a right-click on the Outline offers after Cut, Copy and Paste. */
function outlineViewActions(host: Host, isDisabled: (command: string) => boolean): MenuAction[] {
	const action = commandRunner(host, isDisabled);
	return [
		{
			label: t("outline-view.promote"),
			shortcut: "Alt+Shift+Left",
			...action("paragraph.outline-promote"),
		},
		{
			label: t("outline-view.demote"),
			shortcut: "Alt+Shift+Right",
			...action("paragraph.outline-demote"),
			run: () => demoteInOutline(host.session),
		},
		{
			label: t("outline-view.move-up"),
			shortcut: "Alt+Shift+Up",
			...action("paragraph.outline-move-up"),
		},
		{
			label: t("outline-view.move-down"),
			shortcut: "Alt+Shift+Down",
			...action("paragraph.outline-move-down"),
		},
		{ label: t("outline-view.collapse"), ...action("view.outline-collapse") },
		{ label: t("outline-view.expand"), ...action("view.outline-expand") },
		{ label: t("outline-view.collapse-all"), ...action("view.outline-collapse-all") },
		{ label: t("outline-view.expand-all"), ...action("view.outline-expand-all") },
	];
}

/** Cut, Copy and Paste, as the Edit menu and the menus of a right-click show them. The browser answers their keys. */
function clipboardActions(
	{ session }: Host,
	isDisabled: (command: string) => boolean,
): ClipboardActions {
	return {
		cut: {
			label: t("edit.cut"),
			shortcut: "Ctrl+X",
			disabled: isDisabled("edit.cut"),
			run: () => copyFromMenu(session, "cut"),
		},
		copy: {
			label: t("edit.copy"),
			shortcut: "Ctrl+C",
			disabled: isDisabled("edit.copy"),
			run: () => copyFromMenu(session, "copy"),
		},
		paste: {
			label: t("edit.paste"),
			shortcut: "Ctrl+V",
			disabled: isDisabled("edit.paste"),
			run: () => pasteFromMenu(session),
		},
	};
}

/** Undo, and Redo or Repeat, named after the changes that they are for. */
function historyActions(
	host: Host,
	{ undo, undoItem, redoItem }: SlidesSessionState["history"],
	isDisabled: (command: string) => boolean,
): HistoryActions {
	const action = commandRunner(host, isDisabled);
	return {
		undo: { label: undoItem, shortcut: "Ctrl+Z", ...action("edit.undo") },
		redo: { label: redoItem, shortcut: "Ctrl+Y", ...action("edit.redo") },
		changes: undo,
		isRepeat: undone().length === 0 && !isDisabled("edit.redo"),
	};
}

/** The other actions on what is selected, by name, as the Edit menu shows them. */
function selectionActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	return {
		duplicate: { label: t("edit.duplicate"), shortcut: "Ctrl+D", ...action("edit.duplicate") },
		remove: { label: t("edit.delete"), shortcut: "Delete", ...action("edit.delete") },
	};
}

/** The actions that open the Find and the Replace dialog, by name. */
function findActions(isDisabled: (command: string) => boolean) {
	const find: MenuAction = {
		label: t("edit.find"),
		shortcut: "Ctrl+F",
		disabled: isDisabled("edit.find"),
		run: () => openFind("find"),
	};
	const replace: MenuAction = {
		label: t("edit.replace"),
		shortcut: "Ctrl+H",
		disabled: isDisabled("edit.replace"),
		run: () => openFind("replace"),
	};
	return { find, replace };
}

/** The actions that copy formatting and give it to others, in the order of the Edit menu. */
function formattingActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	return {
		painter: {
			label: t("edit.format-painter"),
			checked: isPainting(),
			...action("format.painter"),
		},
		locked: { label: t("edit.lock-format-painter"), ...action("format.painter-locked") },
		copy: {
			label: t("edit.copy-formatting"),
			shortcut: "Ctrl+Shift+C",
			...action("format.copy-formatting"),
		},
		paste: {
			label: t("edit.paste-formatting"),
			shortcut: "Ctrl+Alt+V",
			...action("format.paste-formatting"),
		},
	};
}

/** Puts the focus back in the text or the notes being edited. */
function focusEdited(): void {
	if (notesSelection() === null) focusText();
	else focusNotes();
}

/** The actions of the Edit menu but for Select All, by name. */
function editActions(
	host: Host,
	history: SlidesSessionState["history"],
	isDisabled: (command: string) => boolean,
) {
	return {
		history: historyActions(host, history, isDisabled),
		clipboard: clipboardActions(host, isDisabled),
		selection: selectionActions(host, isDisabled),
		formatting: formattingActions(host, isDisabled),
		finding: findActions(isDisabled),
	};
}

/** What the Edit menu offers. */
function editMenu(
	{ history, clipboard, selection, formatting, finding }: ReturnType<typeof editActions>,
	selectAll: MenuAction,
): MenuEntry[] {
	return [
		history.undo,
		history.redo,
		...Object.values(clipboard),
		unavailable(t("edit.paste-options")),
		unavailable(t("edit.paste-special")),
		...Object.values(selection),
		selectAll,
		...Object.values(formatting),
		...Object.values(finding),
		unavailable(t("edit.replace-fonts")),
	];
}

/** The keys that undo and redo, wherever the focus is. */
function historyKeys({ undo, redo }: HistoryActions): Shortcut[] {
	return [undo, redo, { ...redo, shortcut: "F4" }];
}

/** The keys that copy and paste formatting. */
function formattingKeys({ copy, paste }: ReturnType<typeof formattingActions>): Shortcut[] {
	return [copy, { ...copy, shortcut: "Ctrl+Alt+C" }, paste];
}

/** The keys that copy and delete what is selected. In text being edited, Delete and Backspace delete characters instead. */
function selectionKeys({ duplicate, remove }: ReturnType<typeof selectionActions>): Shortcut[] {
	if (editedText() !== null) return [duplicate];
	return [duplicate, remove, { ...remove, shortcut: "Backspace" }];
}

/** Selects all the slides in Slide Sorter or while the thumbnail pane has the focus, and else all there is on the slide or in its text. */
function selectAllAction(
	{ session }: Host,
	inThumbnails: boolean,
	isDisabled: (command: string) => boolean,
): MenuAction {
	const picksSlides = inThumbnails || view() === "slide-sorter";
	const command = picksSlides ? "slide.select-all" : "select.all";
	return {
		label: t("edit.select-all"),
		shortcut: "Ctrl+A",
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	};
}

/**
 * The actions on characters and on lists, by name, as the Font and Paragraph toolbars and the Format
 * menu show them. A toggle is on while its name is among those `pressed`.
 */
function textActions(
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
	const font = {
		bold: toggle(t("font.bold"), "text.bold", "Ctrl+B"),
		italic: toggle(t("font.italic"), "text.italic", "Ctrl+I"),
		underline: toggle(t("font.underline"), "text.underline", "Ctrl+U"),
		strikethrough: toggle(t("font.strikethrough"), "text.strikethrough"),
		shadow: toggle(t("highlight.shadow"), "text.shadow"),
		superscript: toggle(t("font.superscript"), "text.superscript", "Ctrl+Shift+="),
		subscript: toggle(t("font.subscript"), "text.subscript", "Ctrl+Shift+-"),
		increase: action(t("font.increase-size"), "text.increase-size", "Ctrl+Shift+>"),
		decrease: action(t("font.decrease-size"), "text.decrease-size", "Ctrl+Shift+<"),
	};
	const lists = {
		bullets: toggle(t("format.bullets"), "paragraph.bullets"),
		numbering: toggle(t("format.numbering"), "paragraph.numbering"),
		decrease: action(t("list.decrease-level"), "paragraph.decrease-level", "Alt+Shift+Left"),
		increase: action(t("list.increase-level"), "paragraph.increase-level", "Alt+Shift+Right"),
	};
	return { font, lists };
}

/** The action that opens the Font dialog. */
function fontDialogAction(isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("format.font"),
		shortcut: "Ctrl+T",
		disabled: isDisabled("format.font"),
		run: () => openFontDialog("font"),
	};
}

/** The spaces between characters that Format > Character Spacing offers, and the dialog for any other. */
function characterSpacingMenu(
	{ session }: Host,
	isDisabled: (command: string) => boolean,
): Submenu {
	const shown = spacingShown();
	const spacings = CHARACTER_SPACINGS.map(({ name, points }) => ({
		label: t(`character-spacing.${name}`),
		checked: shown === points,
		isChoice: true,
		run: () => runCommand(session, "text.character-spacing", { spacing: name }),
	}));
	const more = { label: t("character-spacing.more"), run: () => openFontDialog("spacing") };
	return {
		label: t("character-spacing.title"),
		disabled: isDisabled("text.character-spacing"),
		items: [...spacings, more],
	};
}

/** The ways to change the case of text and to clear its formatting. No menu shows `cycle`, which has a key alone. */
function caseActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	const change: Submenu = {
		label: t("text-case.change-case"),
		disabled: isDisabled("text.change-case"),
		items: LETTER_CASES.map((name) => ({
			label: t(`text-case.${name}`),
			run: () => runCommand(host.session, "text.change-case", { case: name }),
		})),
	};
	const cycle: Shortcut = { shortcut: "Shift+F3", ...action("text.cycle-case") };
	const clear: MenuAction = {
		label: t("text-case.clear-formatting"),
		shortcut: "Ctrl+Space",
		...action("text.clear-formatting"),
	};
	return { change, cycle, clear };
}

/** The theme's, the standard and the recent colours, which every colour menu offers. `give` takes the name of the one chosen. */
function colourGroups(give: (colour: string, hex: string) => void, disabled = false): MenuEntry[] {
	const swatch = ({ name, label, hex }: PaletteColour) => ({
		label,
		hex,
		disabled,
		run: () => give(name, hex),
	});
	const recent = recentColours().map((hex) => swatch({ name: hex, label: hex, hex }));
	const slide = currentSlide();
	const theme = slide === undefined ? [] : themePalette(slide.colours);
	return [
		{ label: t("colour.theme"), rows: theme.map((row) => row.map(swatch)) },
		{ label: t("colour.standard"), rows: [standardPalette().map(swatch)] },
		...(recent.length === 0 ? [] : [{ label: t("colour.recent"), rows: [recent] }]),
	];
}

/** What Format > Font Colour and the arrow beside Font Colour offer. */
function fontColours({ session }: Host): MenuEntry[] {
	const give = ({ colour, transparency = 0 }: { colour: string; transparency?: number }) =>
		runCommand(session, "text.font-colour", { colour, transparency });
	const request = (tool: "dialog" | "eyedropper") => {
		const { hex, transparency } = formatsNow()[0]?.colour ?? { hex: "#000000", transparency: 0 };
		requestColour({ tool, current: { colour: hex, transparency }, choose: give });
	};
	return [
		{ label: t("colour.automatic"), run: () => give({ colour: "Automatic" }) },
		...colourGroups((colour) => give({ colour })),
		{ label: t("colour.more"), run: () => request("dialog") },
		{ label: t("colour.eyedropper"), run: () => request("eyedropper") },
	];
}

/** The colours that Format > Text Highlight Colour offers, in rows of five, and the item that takes the highlight away. */
function highlightMenu({ session }: Host, isDisabled: (command: string) => boolean): Submenu {
	const give = (colour: string) => () => runCommand(session, "text.highlight", { colour });
	const swatches = HIGHLIGHTS.map(({ name, hex, label }) => ({
		label: t(label),
		hex,
		run: give(name),
	}));
	const rows = [0, 5, 10].map((start) => swatches.slice(start, start + 5));
	return {
		label: t("highlight.title"),
		disabled: isDisabled("text.highlight"),
		items: [
			{ label: t("highlight.colours"), rows },
			{ label: t("highlight.none"), run: give(NO_COLOUR) },
		],
	};
}

/** The item of a dialog's colours that asks for any other, where the colour is `current` now, as #RRGGBB. */
function moreColours(current: string, choose: (colour: string) => void): MenuAction {
	const request = () =>
		requestColour({
			tool: "dialog",
			current: { colour: current || "#000000", transparency: 0 },
			choose: ({ colour }) => choose(colour),
		});
	return { label: t("colour.more"), run: request };
}

/** What the button of a colour offers in a dialog, where the colour is `current` now, as #RRGGBB. */
function dialogColours(current: string, choose: (colour: string) => void): MenuEntry[] {
	return [
		{ label: t("colour.automatic"), run: () => choose(AUTOMATIC) },
		...colourGroups(choose),
		moreColours(current, choose),
	];
}

/** What the button of a theme's colour offers, which takes each as #RRGGBB, as it cannot follow the theme. */
function plainColours(current: string, choose: (hex: string) => void): MenuEntry[] {
	return [...colourGroups((_, hex) => choose(hex)), moreColours(current, choose)];
}

/** What the menus that paint the selected objects' fill or outline need to know of it. */
interface Paint {
	readonly command: "shape.fill" | "shape.outline" | "picture.border" | "table.shading";
	/** The item that takes the paint away. */
	readonly none: MenuAction;
	readonly moreLabel: string;
	/** The colour the Colours dialog starts with. */
	current(): ChosenColour;
}

/** The colours to paint the selected objects with, by name, and the ways to choose another or none. */
function paintActions(
	{ session }: Host,
	isDisabled: (command: string) => boolean,
	{ command, none, moreLabel, current }: Paint,
) {
	const disabled = isDisabled(command);
	const paint = (args: ChosenColour) => runCommand(session, command, { ...args });
	const more: MenuAction = {
		label: moreLabel,
		disabled,
		run: () => requestColour({ tool: "dialog", current: current(), choose: paint }),
	};
	const colours = colourGroups((colour) => paint({ colour, transparency: 0 }), disabled);
	return { colours, none, more };
}

/** The ways to give the selected shapes a fill, by name, as Shape Fill and the Format Shape pane show them. */
function fillActions(host: Host, isDisabled: (command: string) => boolean) {
	const current = () => {
		const { hex, transparency } = fillShown().colour ?? { hex: "#FFFFFF", transparency: 0 };
		return { colour: hex, transparency };
	};
	const paints = paintActions(host, isDisabled, {
		command: "shape.fill",
		none: { label: t("fill.no-fill"), ...commandRunner(host, isDisabled)("shape.no-fill") },
		moreLabel: t("fill.more-colours"),
		current,
	});
	const pick: ColourRequest["choose"] = (_, point) =>
		runCommand(host.session, "shape.fill-eyedropper", { ...point });
	const eyedropper: MenuAction = {
		label: t("colour.eyedropper"),
		disabled: isDisabled("shape.fill-eyedropper"),
		run: () => requestColour({ tool: "eyedropper", current: current(), choose: pick }),
	};
	return { ...paints, eyedropper };
}

/** The item that picks a colour from the slide. `current` is what the colour is now. */
function pickAction(
	disabled: boolean,
	current: () => ChosenColour,
	choose: (colour: string) => void,
): MenuAction {
	return {
		label: t("colour.eyedropper"),
		disabled,
		run: () =>
			requestColour({
				tool: "eyedropper",
				current: current(),
				choose: ({ colour }) => choose(colour),
			}),
	};
}

/** The colour of the selected objects' outline, which the Colours dialog starts with. */
function outlineColour(): ChosenColour {
	const { hex, transparency } = outlineShown().colour ?? { hex: "#000000", transparency: 0 };
	return { colour: hex, transparency };
}

/** The ways to give the selected objects an outline colour, by name, as Shape Outline and the Format Shape pane show them. */
function outlineActions(host: Host, isDisabled: (command: string) => boolean) {
	return paintActions(host, isDisabled, {
		command: "shape.outline",
		none: {
			label: t("outline.no-outline"),
			...commandRunner(host, isDisabled)("shape.no-outline"),
		},
		moreLabel: t("outline.more-colours"),
		current: outlineColour,
	});
}

/** The submenus that set how the outline of the selected objects is drawn, by name. `give` takes the settings of the item chosen. */
function lineMenus({ session }: Host, give: (settings: GivenLineSettings) => void) {
	const { kind, settings, takesArrows } = outlineShown();
	const shown: Readonly<Record<string, unknown>> = kind === "none" ? {} : settings;
	const choice = (label: string, given: GivenLineSettings): MenuAction => ({
		label,
		isChoice: true,
		checked: Object.entries(given).every(([name, value]) => shown[name] === value),
		picture: () => <LinePicture settings={given} />,
		run: () => give(given),
	});
	const more = (label: string): MenuAction => ({
		label,
		run: () => runCommand(session, "format.shape-pane", { section: "line" }),
	});
	const weights = WEIGHTS.map(([written, width]) =>
		choice(t("outline.points", { width: written }), { width }),
	);
	const sketches = choicesOf("sketch").map(({ value, label }) => choice(label, { sketch: value }));
	const dashes = choicesOf("dash").map(({ value, label }) => choice(label, { dash: value }));
	const arrows = ARROW_STYLES.map((style, index) =>
		choice(t("outline.arrow-style", { number: index + 1 }), style),
	);
	const moreLines = more(t("outline.more-lines"));
	return {
		weight: { label: t("outline.weight"), items: [...weights, moreLines] },
		sketched: { label: t("outline.sketched"), items: sketches },
		dashes: { label: t("outline.dashes"), items: [...dashes, moreLines] },
		arrows: {
			label: t("outline.arrows"),
			disabled: !takesArrows,
			items: [...arrows, more(t("outline.more-arrows"))],
		},
	};
}

/** The items of a menu's gallery in rows of a number of columns. */
function inRows<Item>(items: readonly Item[], columns: number): Item[][] {
	const starts = items.flatMap((_, index) => (index % columns === 0 ? [index] : []));
	return starts.map((start) => items.slice(start, start + columns));
}

/** The item at the end of a submenu of Shape Fill that opens the Format Shape pane at Fill. */
function fillOptions({ session }: Host, label: string): MenuAction {
	return { label, run: () => runCommand(session, "format.shape-pane", { section: "fill" }) };
}

/** The command that the Format Background pane runs. */
const BACKGROUND_COMMAND = "design.background-fill";

/** What a menu of gradients makes them from, and how it gives the one chosen. */
interface GradientChoice {
	readonly disabled: boolean;
	/** The fill whose colour they vary. */
	fill(): DrawnFill;
	give(variation: string, dark: boolean): void;
	/** What the menu offers after them. */
	readonly more: readonly MenuEntry[];
}

/** The variations of a fill's colour as gradients, each in nine directions. */
function gradientMenu({ disabled, fill, give, more }: GradientChoice): Submenu {
	const hex = backgroundHex();
	const variations = (label: string, dark: boolean): Submenu => {
		const swatches = VARIATION_NAMES.map((name) => ({
			label: t(`gradient-variation.${name}`),
			hex,
			picture: () => <GradientPicture gradient={gradientPreview(fill(), name, dark)} />,
			run: () => give(name, dark),
		}));
		return { label, items: [{ label, rows: inRows(swatches, 3) }] };
	};
	return {
		label: t("fill.gradient"),
		disabled,
		items: [
			{ label: t("fill-effects.no-gradient"), run: () => give("No Gradient", false) },
			variations(t("fill-effects.light-variations"), false),
			variations(t("fill-effects.dark-variations"), true),
			...more,
		],
	};
}

/** The gallery of textures. `give` takes the name of the one chosen. */
function textureGallery(give: (texture: string) => void): MenuEntry[] {
	const hex = backgroundHex();
	const swatches = TEXTURE_NAMES.map((texture) => ({
		label: t(`texture.${texture}`),
		hex,
		picture: () => <TexturePicture name={texture} />,
		run: () => give(texture),
	}));
	return [{ label: t("fill-effects.textures"), rows: inRows(swatches, 4) }];
}

/** The gallery of textures, as Shape Fill and the Format Shape pane offer it. */
function shapeTextures({ session }: Host): MenuEntry[] {
	return textureGallery((texture) => runCommand(session, "shape.fill-texture", { texture }));
}

/** Shape Fill's Gradient. */
function shapeGradients(host: Host, isDisabled: (command: string) => boolean): Submenu {
	return gradientMenu({
		disabled: isDisabled("shape.fill-gradient"),
		fill: () => selectedShapes()[0]?.fill ?? NO_FILL,
		give: (variation, dark) => runCommand(host.session, "shape.fill-gradient", { variation, dark }),
		more: [fillOptions(host, t("fill-effects.more-gradients"))],
	});
}

/** What Format > Shape Fill and the Drawing toolbar's Shape Fill offer. */
function fillMenu(
	host: Host,
	{ colours, none, more, eyedropper }: ReturnType<typeof fillActions>,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const picture: MenuAction = {
		label: t("fill.picture"),
		disabled: isDisabled("shape.fill-picture"),
		run: () => void requestFillPicture(host.openware, host.session, "shape.fill-picture"),
	};
	const texture: Submenu = {
		label: t("fill.texture"),
		disabled: isDisabled("shape.fill-texture"),
		items: [...shapeTextures(host), fillOptions(host, t("fill-effects.more-textures"))],
	};
	return [...colours, none, more, eyedropper, picture, shapeGradients(host, isDisabled), texture];
}

/** The gallery of a task pane's Preset gradients: a row of each kind, in the accent colours. */
function gradientPresets({ session }: Host, editor: FillEditor): MenuEntry[] {
	const hex = backgroundHex();
	const rows = PRESET_KINDS.map((kind) =>
		PRESET_ACCENTS.map((accent) => ({
			label: t("fill-effects.preset-name", {
				kind: t(`gradient-preset.${kind}`),
				colour: t(`colour.accent-${accent}`),
			}),
			hex,
			picture: () => <GradientPicture gradient={presetPreview(kind, accent)} />,
			run: () => editor.setGradient(session, { preset: presetName(kind, accent) }),
		})),
	);
	return [{ label: t("fill-effects.presets"), rows }];
}

/** What the button of a colour in the Format Shape pane offers, where `current` is what the Colours dialog starts with. */
function settingColours(current: () => ChosenColour, choose: (chosen: ChosenColour) => void) {
	const request = () => requestColour({ tool: "dialog", current: current(), choose });
	return [
		...colourGroups((colour) => choose({ colour, transparency: current().transparency })),
		{ label: t("colour.more"), run: request },
	];
}

/** The menus of the settings of gradients and patterns in a task pane, which `editor` changes. */
function fillEffectMenus(host: Host, editor: FillEditor) {
	const { session } = host;
	const patternColours = (name: "foreground" | "background") =>
		settingColours(
			() => ({ colour: editor.patternShown()?.[name].hex ?? "#FFFFFF", transparency: 0 }),
			({ colour }) => editor.fillWithPattern(session, { [name]: colour }),
		);
	return {
		gradientPresets: gradientPresets(host, editor),
		stopColours: settingColours(editor.selectedStopColour, (chosen) =>
			editor.changeStopColour(session, { ...chosen }),
		),
		foregrounds: patternColours("foreground"),
		backgrounds: patternColours("background"),
	};
}

/** The menus of the Format Background pane. */
function backgroundMenus(host: Host): BackgroundMenus {
	const { openware, session } = host;
	const choose = (chosen: ChosenColour) => setBackgroundColour(session, chosen);
	const pick = (colour: string) => setBackgroundColour(session, { colour });
	return {
		colours: [
			...settingColours(backgroundColour, choose),
			// Only the slide editor has what picks a colour from the slide.
			pickAction(!["normal", "outline"].includes(view()), backgroundColour, pick),
		],
		effects: {
			...fillEffectMenus(host, backgroundFill),
			textures: textureGallery((texture) => setBackgroundTexture(session, texture)),
			insertPicture: () =>
				void requestFillPicture(openware, session, BACKGROUND_COMMAND, { type: "picture" }),
		},
	};
}

/** Opens the Format Background pane. */
function backgroundAction(isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("design.format-background"),
		disabled: isDisabled(BACKGROUND_COMMAND),
		run: () => openTaskPane("format-background", "background-fill"),
	};
}

/** What the menus that paint the selected objects offer, with those of the Format Shape pane. */
interface PaintMenus extends PaneMenus {
	/** What Shape Fill and Shape Outline offer. */
	readonly fills: readonly MenuEntry[];
	readonly outlines: readonly MenuEntry[];
}

function paintMenus(host: Host, isDisabled: (command: string) => boolean): PaintMenus {
	const fills = fillActions(host, isDisabled);
	const { colours, none, more } = outlineActions(host, isDisabled);
	const lines = lineMenus(host, (given) => runCommand(host.session, "shape.line", { ...given }));
	return {
		fills: fillMenu(host, fills, isDisabled),
		outlines: [...colours, none, more, ...Object.values(lines)],
		fillColours: [...fills.colours, fills.more, fills.eyedropper],
		lineColours: [...colours, more],
		fillEffects: {
			...fillEffectMenus(host, shapeFill),
			textures: shapeTextures(host),
			insertPicture: () =>
				void requestFillPicture(host.openware, host.session, "shape.fill-picture"),
		},
		effectPresets: (name) => effectPresets(name, shapeEffectGiver(host)),
		effectColours: (name) => effectColours(host, name),
		pictures: {
			corrections: () => correctionGalleries(host),
			colour: () => colourGalleries(host),
			recolour: () => recolourMenu(host),
			transparency: () => transparencyGallery(host),
		},
	};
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

/** The numbers of columns that Format > Columns offers, by name. */
const COLUMN_COUNTS = { "one-column": 1, "two-columns": 2, "three-columns": 3 } as const;

/** What the Format menu offers for the direction, columns and tab stops of text. `moreOptions` opens the pane that has the rest. */
function textLayoutMenus(
	{ session }: Host,
	moreOptions: MenuAction,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const shown = textLayoutShown();
	const directions = DIRECTION_NAMES.map((direction) => ({
		label: t(`text-layout.${direction}`),
		checked: shown.direction === direction,
		isChoice: true,
		run: () => runCommand(session, "text.direction", { direction }),
	}));
	const names = Object.keys(COLUMN_COUNTS) as (keyof typeof COLUMN_COUNTS)[];
	const columns = names.map((name) => ({
		label: t(`text-layout.${name}`),
		checked: shown.columns === COLUMN_COUNTS[name],
		isChoice: true,
		run: () => runCommand(session, "text.columns", { number: COLUMN_COUNTS[name] }),
	}));
	return [
		{
			label: t("text-layout.direction"),
			disabled: isDisabled("text.direction"),
			items: [...directions, moreOptions],
		},
		{
			label: t("text-layout.columns"),
			disabled: isDisabled("text.columns"),
			items: [...columns, { label: t("text-layout.more-columns"), run: columnsDialog.open }],
		},
		{ label: t("text-layout.tabs"), disabled: isDisabled("format.tabs"), run: tabsDialog.open },
	];
}

/** What the Format menu offers for paragraphs, and for how their text lies in its object. */
function paragraphMenus(
	host: Host,
	alignments: readonly MenuAction[],
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const { session } = host;
	const disabled = isDisabled("format.paragraph");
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
	const moreOptions = {
		label: t("paragraph.more-options"),
		run: () => runCommand(session, "format.shape-pane", { section: "text-box" }),
	};
	return [
		{ label: t("format.paragraph"), disabled, run: paragraphDialog.open },
		{ label: t("paragraph.alignment"), disabled, items: [...alignments, ...directions] },
		{
			label: t("paragraph.align-text"),
			disabled,
			items: [position("top"), position("middle"), position("bottom"), moreOptions],
		},
		{
			label: t("paragraph.line-spacing"),
			disabled,
			items: [
				...spacings,
				{ label: t("paragraph.line-spacing-options"), run: paragraphDialog.open },
			],
		},
		...textLayoutMenus(host, moreOptions, isDisabled),
	];
}

/** The gallery of Format > Shape Styles, each style drawn on the theme's background colour. */
function shapeStyleMenu({ session }: Host, isDisabled: (command: string) => boolean): Submenu {
	const shown = shownStyle();
	const hex = backgroundHex();
	const swatch = (style: ShapeStyle): Swatch => ({
		label: t("shape-styles.name", { style: t(style.kind), colour: t(style.colour) }),
		hex,
		checked: style.name === shown,
		picture: () => <StylePicture style={style} />,
		run: () => runCommand(session, "shape.style", { style: style.name }),
	});
	return {
		label: t("shape-styles.title"),
		disabled: isDisabled("shape.style"),
		items: styleGroups.map(({ label, rows }) => ({
			label: t(label),
			rows: rows.map((row) => row.map(swatch)),
		})),
	};
}

/** What the item of a gallery of effects gives: a preset by its name, or the width of soft edges. */
type GivenPreset = { readonly preset: string } | { readonly size: number };

/** Gives what a person chose of an effect to the selected objects. */
type EffectGiver = (name: EffectName, given: GivenPreset) => void;

/** Gives effects as Format > Shape Effects and the Format Shape pane do. */
function shapeEffectGiver({ session }: Host): EffectGiver {
	return (name, given) => runCommand(session, EFFECT_KINDS[name].command, { ...given });
}

/** The widths of soft edges that menus offer. */
function softEdgeItems(give: EffectGiver): MenuAction[] {
	const { fields } = EFFECT_KINDS["soft-edges"];
	const { settingIn } = effectShown("soft-edges");
	const shown = fields.map(settingIn)[0];
	const choice = (label: string, size: number): MenuAction => ({
		label,
		checked: shown === size,
		isChoice: true,
		run: () => give("soft-edges", { size }),
	});
	return [
		choice(t("shape-effects.no-soft-edges"), 0),
		...SOFT_EDGES.map((width) => choice(t("shape-effects.points", { width }), width)),
	];
}

/** The theme's background colour on the current slide, which galleries draw their pictures on. */
function backgroundHex(): string {
	const slide = currentSlide();
	return slide === undefined ? "" : shownColour("Background 1", slide.colours);
}

/** A gallery of effects as a menu shows it. */
interface EffectGalleryView {
	readonly gallery: Pick<EffectGallery, "none" | "presets">;
	/** The name of the preset that the selected objects have in common. */
	readonly shown: string | undefined;
	/** Draws a preset. */
	picture(preset: EffectPreset): JSX.Element;
	/** Gives the preset of a name to the selected objects. */
	choose(preset: string): void;
}

/** The gallery of an effect's presets, each drawn on the theme's background colour, after the item that takes the effect away. */
function effectGallery({ gallery, shown, picture, choose }: EffectGalleryView): MenuEntry[] {
	const { none, presets } = gallery;
	const hex = backgroundHex();
	const give = (preset: string) => ({
		checked: shown === preset,
		run: () => choose(preset),
	});
	const groups = presets.map(({ label, rows }) => ({
		label: t(label),
		rows: rows.map((row) =>
			row.map((preset) => ({
				label: preset.label(),
				hex,
				picture: () => picture(preset),
				...give(preset.name),
			})),
		),
	}));
	return [{ label: t(none.label), isChoice: true, ...give(none.name) }, ...groups];
}

/** What the Presets button of an effect's section in the Format Shape pane offers, and the effect's submenus. */
function effectPresets(name: EffectName, give: EffectGiver): MenuEntry[] {
	if (name === "soft-edges") return softEdgeItems(give);
	return effectGallery({
		gallery: EFFECT_KINDS[name],
		shown: effectShown(name).preset,
		picture: ({ element }) => <EffectPicture effect={element} />,
		choose: (preset) => give(name, { preset }),
	});
}

/** The colours that a shadow or a glow can have, which stays as transparent as it is unless the Colours dialog gives it another. */
function effectColours({ session }: Host, name: EffectName): MenuEntry[] {
	const { command } = EFFECT_KINDS[name];
	const request = () => {
		const { hex, transparency } = effectShown(name).colour ?? { hex: "#000000", transparency: 0 };
		requestColour({
			tool: "dialog",
			current: { colour: hex, transparency },
			choose: (chosen) => runCommand(session, command, { ...chosen }),
		});
	};
	return [
		...colourGroups((colour) => runCommand(session, command, { colour })),
		{ label: t("colour.more"), run: request },
	];
}

/** The item at the end of an effect's submenu that opens the Format Shape pane at the effect's section. */
function effectOptions({ session }: Host, label: string, section: PaneSectionName): MenuAction {
	return { label, run: () => runCommand(session, "format.shape-pane", { section }) };
}

/** The submenus of the effects that both shapes and pictures get from their menus. */
function effectMenus(host: Host, give: EffectGiver): Submenu[] {
	const effect = (name: EffectName, ...more: readonly MenuEntry[]): Submenu => ({
		label: t(`format-shape.${name}`),
		items: [
			...effectPresets(name, give),
			...more,
			effectOptions(host, t(`shape-effects.${name}-options`), name),
		],
	});
	const glowColours: Submenu = {
		label: t("shape-effects.more-glow-colours"),
		items: effectColours(host, "glow"),
	};
	return [
		effect("shadow"),
		effect("reflection"),
		effect("glow", glowColours),
		effect("soft-edges"),
	];
}

/** What Format > Shape Effects offers. */
function effectsMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	return {
		label: t("shape.effects"),
		disabled: isDisabled("shape.shadow"),
		items: [
			...effectMenus(host, shapeEffectGiver(host)),
			unavailable(t("shape-effects.bevel")),
			unavailable(t("format-shape.3-d-rotation")),
		],
	};
}

/** The actions that open the Format Shape pane, by name, as the Format menu and an object's menu show them. */
function paneActions({ session }: Host, isDisabled: (command: string) => boolean) {
	const disabled = isDisabled("format.shape-pane");
	const size: MenuAction = {
		label: t("object.size-position"),
		disabled,
		run: () => runCommand(session, "format.shape-pane", { section: "size" }),
	};
	const format: MenuAction = {
		label: t("format-shape.title"),
		disabled,
		run: () => runCommand(session, "format.shape-pane"),
	};
	return { size, format };
}

/** Some categories of the Shapes gallery, each shape of which runs `command` with its name. */
function shapeChoices(
	{ session }: Host,
	categories: typeof AREA_SHAPES,
	command: "shape.change" | "picture.crop-to-shape",
): Submenu[] {
	const choice = (id: ShapeId): MenuAction => {
		const label = galleryName(id);
		return {
			label,
			picture: () => <ShapePicture id={id} />,
			run: () => runCommand(session, command, { shape: label }),
		};
	};
	return categories.map(({ name, shapes }) => ({
		label: t(`shapes.${name}`),
		items: shapes.map(choice),
	}));
}

/** The shapes that the selected ones can become. */
function changeShapeMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	return {
		label: t("shape.change"),
		disabled: isDisabled("shape.change"),
		items: shapeChoices(host, AREA_SHAPES, "shape.change"),
	};
}

/** The action that starts and ends editing the points of the selected shape. */
function editPointsAction(host: Host, isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("shape.edit-points"),
		checked: pointedShape() !== undefined,
		...commandRunner(host, isDisabled)("shape.edit-points"),
	};
}

/** What a right-click on the outline of a shape whose points are edited offers: for the point there, or between points only adding one. */
function pointMenu({ session }: Host): MenuEntry[] {
	const target = pointTarget();
	const onPoint = (label: string, command: string, args: Arguments = {}): MenuAction => ({
		label,
		disabled: target === null || target.point === null,
		run: () => runCommand(session, command, { point: target?.point, ...args }),
	});
	return [
		{
			label: t("shape.add-point"),
			disabled: target === null,
			run: () => runCommand(session, "shape.add-point", { ...target?.adds }),
		},
		onPoint(t("shape.delete-point"), "shape.delete-point"),
		onPoint(t("shape.smooth-point"), "shape.point-type", { type: "smooth" }),
		onPoint(t("shape.straight-point"), "shape.point-type", { type: "straight" }),
		onPoint(t("shape.corner-point"), "shape.point-type", { type: "corner" }),
		{
			label: t("shape.exit-edit-points"),
			run: () => runCommand(session, "shape.edit-points", { on: false }),
		},
	];
}

/** What the Format menu offers for shapes, last in it. */
function shapeFormats(
	host: Host,
	{ fills, outlines }: PaintMenus,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	return [
		shapeStyleMenu(host, isDisabled),
		// Never disabled itself, so that its colours can be seen while nothing takes a fill.
		{ label: t("fill.shape"), items: fills },
		{ label: t("outline.shape"), disabled: isDisabled("shape.outline"), items: outlines },
		effectsMenu(host, isDisabled),
		changeShapeMenu(host, isDisabled),
		editPointsAction(host, isDisabled),
		{ label: t("shape.reroute"), ...commandRunner(host, isDisabled)("shape.reroute") },
		unavailable(t("shape.merge")),
		...Object.values(paneActions(host, isDisabled)),
	];
}

/** The galleries of bullets and of numbering, as the Format menu and the menu of text being edited offer them. */
function galleryMenus({ session }: Host, disabled: boolean): MenuEntry[] {
	const { style } = shownList();
	const gallery = (kind: "bullet" | "number", command: string) =>
		galleryStyles(kind).map(({ name, label, sample }) => ({
			label,
			checked: style === name,
			isChoice: true,
			// A numbering's name shows its numbers already.
			...(kind === "bullet" ? { picture: () => <BulletSample text={sample} /> } : {}),
			run: () => runCommand(session, command, { style: name }),
		}));
	return [
		{ label: t("format.bullets"), disabled, items: gallery("bullet", "paragraph.bullets") },
		{ label: t("format.numbering"), disabled, items: gallery("number", "paragraph.numbering") },
	];
}

/** What the Format menu offers for lists after the galleries. */
function listMenu(
	{ increase, decrease }: ReturnType<typeof textActions>["lists"],
	disabled: boolean,
) {
	return [{ label: t("list.title"), disabled, run: bulletsDialog.open }, increase, decrease];
}

/** A bullet beside its name in a menu. */
function BulletSample(props: { text: string }) {
	return (
		<span class="slides-frame__bullet" aria-hidden="true">
			{props.text}
		</span>
	);
}

/** The actions that move objects in the drawing order, as the Arrange menu and an object's menu show them. */
function orderActions({ session }: Host, isDisabled: (command: string) => boolean): OrderActions {
	const action = (label: string, command: string, shortcut: string): MenuAction => ({
		label,
		shortcut,
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
	return {
		toFront: action(t("arrange.bring-to-front"), "arrange.bring-to-front", "Ctrl+Shift+]"),
		forward: action(t("arrange.bring-forward"), "arrange.bring-forward", "Ctrl+]"),
		toBack: action(t("arrange.send-to-back"), "arrange.send-to-back", "Ctrl+Shift+["),
		backward: action(t("arrange.send-backward"), "arrange.send-backward", "Ctrl+["),
	};
}

/** The actions that make and break up groups, as the Arrange menu shows them. */
function groupActions({ session }: Host, isDisabled: (command: string) => boolean) {
	const action = (label: string, command: string): MenuAction => ({
		label,
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
	return {
		group: { ...action(t("arrange.group"), "arrange.group"), shortcut: "Ctrl+G" },
		ungroup: { ...action(t("arrange.ungroup"), "arrange.ungroup"), shortcut: "Ctrl+Shift+G" },
		regroup: action(t("arrange.regroup"), "arrange.regroup"),
	};
}

/** The actions of the Arrange menu that have shortcuts. */
function arrangeActions(host: Host, isDisabled: (command: string) => boolean) {
	const pane: MenuAction = {
		label: t("arrange.selection-pane"),
		shortcut: "Ctrl+F10",
		checked: taskPane() === "selection-pane",
		...commandRunner(host, isDisabled)("arrange.selection-pane"),
	};
	return { order: orderActions(host, isDisabled), groups: groupActions(host, isDisabled), pane };
}

/** Lining objects up and spacing them, and what they are lined up with. `action` makes the item of a command. */
function alignMenu(
	action: (label: string, command: string) => MenuAction,
	alignTo: SlidesSessionState["alignTo"],
): MenuEntry {
	const choice = (label: string, command: string, checked: boolean): MenuAction => ({
		...action(label, command),
		checked,
		isChoice: true,
	});
	const slide = choice(t("align.to-slide"), "arrange.align-to-slide", alignTo === "slide");
	const selected = choice(t("align.selected"), "arrange.align-selected", alignTo === "selected");
	const left = action(t("align.left"), "arrange.align-left");
	return {
		label: t("arrange.align"),
		disabled: left.disabled ?? false,
		items: [
			left,
			action(t("align.centre"), "arrange.align-centre"),
			action(t("align.right"), "arrange.align-right"),
			action(t("align.top"), "arrange.align-top"),
			action(t("align.middle"), "arrange.align-middle"),
			action(t("align.bottom"), "arrange.align-bottom"),
			action(t("align.distribute-horizontally"), "arrange.distribute-horizontally"),
			action(t("align.distribute-vertically"), "arrange.distribute-vertically"),
			slide,
			selected,
		],
	};
}

/** What the Arrange menu offers, from the actions on the drawing order and on groups, which have shortcuts. */
function arrangeMenu(
	{ session }: Host,
	{ order, groups, pane }: ReturnType<typeof arrangeActions>,
	alignTo: SlidesSessionState["alignTo"],
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const action = (label: string, command: string): MenuAction => ({
		label,
		disabled: isDisabled(command),
		run: () => runCommand(session, command),
	});
	const moreOptions: MenuAction = {
		label: t("arrange.more-rotation-options"),
		disabled: isDisabled("format.shape-pane"),
		run: () => runCommand(session, "format.shape-pane", { section: "size" }),
	};
	const rotations = [
		action(t("arrange.rotate-right"), "arrange.rotate-right"),
		action(t("arrange.rotate-left"), "arrange.rotate-left"),
		action(t("arrange.flip-vertical"), "arrange.flip-vertical"),
		action(t("arrange.flip-horizontal"), "arrange.flip-horizontal"),
		moreOptions,
	];
	return [
		...actionsIn(order, groups),
		alignMenu(action, alignTo),
		{ label: t("arrange.rotate"), disabled: isDisabled("arrange.rotate-right"), items: rotations },
		pane,
	];
}

/** An item whose feature Slides does not have yet, so it never applies. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true, run: () => undefined };
}

/** The item that chooses a shape to draw. */
function shapeAction(
	{ session }: Host,
	id: ShapeId,
	isDisabled: (command: string) => boolean,
): MenuAction {
	const label = galleryName(id);
	return {
		label,
		disabled: isDisabled("shape.choose"),
		picture: () => <ShapePicture id={id} />,
		run: () => runCommand(session, "shape.choose", { shape: label }),
	};
}

/** The action that chooses the text box to draw. */
function textBoxAction(host: Host, isDisabled: (command: string) => boolean): MenuAction {
	const { picture: _, ...action } = shapeAction(host, "text-box", isDisabled);
	return action;
}

/** The Shapes gallery: the shapes used last, then every category. */
function shapeMenus(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const items = (shapes: readonly ShapeId[]) =>
		shapes.map((id) => shapeAction(host, id, isDisabled));
	const recent = recentShapes();
	return [
		{ label: t("shapes.recent"), disabled: recent.length === 0, items: items(recent) },
		...GALLERY.map(({ name, shapes }) => ({
			label: t(`shapes.${name}`),
			items: items(shapes),
		})),
	];
}

/** What the Format menu offers, from the actions that the toolbars show too. */
function formatMenu(
	host: Host,
	actions: Pick<
		ReturnType<typeof frameActions>,
		"fontDialog" | "text" | "cases" | "alignments" | "paints"
	>,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const hasNoText = isDisabled("text.font");
	const [text, cases] = [actions.text(), actions.cases()];
	return [
		actions.fontDialog(),
		{ label: t("font.text"), disabled: hasNoText, items: Object.values(text.font) },
		{ label: t("font.colour"), disabled: hasNoText, items: fontColours(host) },
		highlightMenu(host, isDisabled),
		characterSpacingMenu(host, isDisabled),
		cases.change,
		cases.clear,
		...paragraphMenus(host, Object.values(actions.alignments()), isDisabled),
		...galleryMenus(host, isDisabled("paragraph.bullets")),
		...listMenu(text.lists, isDisabled("format.bullets-numbering")),
		...shapeFormats(host, actions.paints(), isDisabled),
	];
}

/** The action that opens the Insert Link dialog, and what a right-click on what can have a link offers: that action, or those on the link that it has. */
function linkActions(host: Host, isDisabled: (command: string) => boolean) {
	const insert: MenuAction = {
		label: t("insert.link"),
		shortcut: "Ctrl+K",
		disabled: isDisabled("insert.link"),
		run: linkDialog.open,
	};
	const open: MenuAction = {
		label: t("link.open"),
		disabled: isDisabled("edit.open-link"),
		run: () => void followLink(host.session),
	};
	const copy: MenuAction = {
		label: t("link.copy"),
		disabled: linkAddress() === undefined,
		run: copyLinkAddress,
	};
	const remove: MenuAction = {
		label: t("link.remove"),
		...commandRunner(host, isDisabled)("edit.remove-link"),
	};
	// The menus of a right-click name the action alone. Its keys show in the Insert menu.
	const { shortcut: _, ...link } = insert;
	const edit: MenuAction = { ...link, label: t("link.edit") };
	return { insert, context: hasLink() ? [edit, open, copy, remove] : [link] };
}

/** The actions that put headers, footers, dates and slide numbers on slides, or in the text being edited while there is one. */
function footerActions({ session }: Host, isDisabled: (command: string) => boolean) {
	const headerFooter: MenuAction = {
		label: t("insert.header-footer"),
		disabled: isDisabled("insert.header-footer"),
		run: headerFooterDialog.open,
	};
	const dateTime: MenuAction = {
		label: t("insert.date-time"),
		disabled: isDisabled("insert.date-time"),
		run: () => (isEditingText() ? dateTimeDialog : headerFooterDialog).open(),
	};
	const slideNumber: MenuAction = {
		label: t("insert.slide-number"),
		disabled: isDisabled("insert.slide-number"),
		run() {
			if (isEditingText()) runCommand(session, "insert.slide-number");
			else headerFooterDialog.open();
		},
	};
	return { headerFooter, dateTime, slideNumber };
}

/** What the Insert menu offers. */
function insertMenu(
	host: Host,
	{ shapes, tables }: { shapes: readonly MenuEntry[]; tables: readonly MenuEntry[] },
	{ pictures, textBox, link }: Readonly<Record<"pictures" | "textBox" | "link", MenuAction>>,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const footers = footerActions(host, isDisabled);
	return [
		{ label: t("insert.table"), disabled: isDisabled("table.insert"), items: tables },
		pictures,
		unavailable(t("insert.photo-album")),
		{ label: t("insert.shapes"), disabled: textBox.disabled ?? false, items: shapes },
		unavailable(t("insert.smartart")),
		unavailable(t("insert.chart")),
		unavailable(t("insert.zoom")),
		link,
		unavailable(t("insert.action")),
		unavailable(t("insert.comment")),
		textBox,
		footers.headerFooter,
		unavailable(t("insert.wordart")),
		footers.dateTime,
		footers.slideNumber,
		unavailable(t("insert.equation")),
		{
			label: t("insert.symbol"),
			disabled: isDisabled("insert.symbol"),
			run: symbolDialog.open,
		},
		unavailable(t("insert.video")),
		unavailable(t("insert.audio")),
	];
}

/** The ways to insert a table, as Insert > Table and the Drawing toolbar's Insert Table offer them. */
function tableItems({ session }: Host): MenuEntry[] {
	return [
		{ insertTable: (columns, rows) => runCommand(session, "table.insert", { columns, rows }) },
		{ label: t("table.insert"), run: tableDialog.open },
		unavailable(t("table.draw")),
	];
}

/** The ways to select, add, remove, merge and split the cells of a table, by name, as the Table menu and a cell's menu show them. */
function cellActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	const select: Submenu = {
		label: t("table.select"),
		items: [
			{ label: t("table.select-table"), ...action("table.select-table") },
			{ label: t("table.select-column"), ...action("table.select-column") },
			{ label: t("table.select-row"), ...action("table.select-row") },
		],
	};
	const insert: Submenu = {
		label: t("table.insert-menu"),
		items: [
			{ label: t("table.insert-row-above"), ...action("table.insert-row-above") },
			{ label: t("table.insert-row-below"), ...action("table.insert-row-below") },
			{ label: t("table.insert-column-left"), ...action("table.insert-column-left") },
			{ label: t("table.insert-column-right"), ...action("table.insert-column-right") },
		],
	};
	return {
		select,
		insert,
		deleteColumns: { label: t("table.delete-columns"), ...action("table.delete-columns") },
		deleteRows: { label: t("table.delete-rows"), ...action("table.delete-rows") },
		deleteTable: { label: t("table.delete"), ...action("table.delete") },
		merge: { label: t("table.merge-cells"), ...action("table.merge-cells") },
		split: {
			label: t("table.split-cells"),
			disabled: isDisabled("table.split-cells"),
			run: splitDialog.open,
		},
	};
}

/** Opens the Format Table pane. */
const formatTableAction = (): MenuAction => ({
	label: t("format-table.title"),
	run: () => openTaskPane("format-table", "cell-size"),
});

/** The margins that a choice of Cell Margins gives, as its item tells them in the unit that lengths show in. */
function marginLabel(name: (typeof MARGIN_NAMES)[number]): string {
	const { name: unit, points } = lengthUnit(navigator.language);
	const shown = (margin: number) => String(Math.round((margin / points) * 100) / 100);
	const { left, top } = CELL_MARGINS[name];
	return t(`table.margins-${name}`, {
		across: shown(left),
		down: shown(top),
		unit: t(`unit.${unit}`),
	});
}

/** The ways to set how the text of the selected cells lies in them, as the Table menu shows them. */
function cellTextMenus({ session }: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const shown = cellLayoutShown();
	const choice = (label: string, checked: boolean, command: string, args: Arguments) => ({
		label,
		checked,
		isChoice: true,
		run: () => runCommand(session, command, args),
	});
	const across = ALIGNMENT_NAMES.map((align) =>
		choice(t(`table.align-${align}`), shown.align === align, "table.align-text", { align }),
	);
	const down = ANCHOR_NAMES.map((align) =>
		choice(t(`table.align-${align}`), shown.vertical === align, "table.align-vertical", { align }),
	);
	const directions = DIRECTION_NAMES.map((direction) =>
		choice(t(`text-layout.${direction}`), shown.direction === direction, "table.text-direction", {
			direction,
		}),
	);
	const margins = MARGIN_NAMES.map((name) =>
		choice(marginLabel(name), shown.marginChoice === name, "table.cell-margins", { margins: name }),
	);
	const custom: MenuAction = {
		label: t("table.custom-margins"),
		run: () => openTaskPane("format-table", "cell-margins"),
	};
	return [
		{
			label: t("table.align"),
			disabled: isDisabled("table.align-text"),
			items: [...across, ...down],
		},
		{
			label: t("text-layout.direction"),
			disabled: isDisabled("table.text-direction"),
			items: directions,
		},
		{
			label: t("format-table.cell-margins"),
			disabled: isDisabled("table.cell-margins"),
			items: [...margins, custom],
		},
	];
}

/** What a right-click on a table's cell offers besides what one on any text does. */
function cellContextMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const cells = cellActions(host, isDisabled);
	return [
		cells.insert,
		cells.deleteRows,
		cells.deleteColumns,
		cells.merge,
		cells.split,
		cells.select,
		formatTableAction(),
	];
}

/** The gallery of Table > Table Styles, each style drawn on a small table, and the item that clears the style. */
function tableStyleMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	const [hex, shown] = [backgroundHex(), styleShown()];
	const groups = STYLE_GROUPS.map(({ label, rows }) => ({
		label: t(label),
		rows: rows.map((row) =>
			row.map((style) => ({
				label: style.label(),
				hex,
				checked: style.name === shown,
				picture: () => <TableStylePicture style={style} />,
				run: () => runCommand(host.session, "table.style", { style: style.name }),
			})),
		),
	}));
	return {
		label: t("table.style"),
		disabled: isDisabled("table.style"),
		items: [
			...groups,
			{
				label: t("table.clear-style"),
				...commandRunner(host, isDisabled)("table.clear-style"),
			},
		],
	};
}

/** What Table > Shading fills cells with. */
function shadingMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	const disabled = isDisabled("table.shading");
	const give = (args: Arguments) => runCommand(host.session, "table.shading", args);
	const current = () => {
		const { hex, transparency } = shadingShown().colour ?? { hex: "#FFFFFF", transparency: 0 };
		return { colour: hex, transparency };
	};
	const { colours, none, more } = paintActions(host, isDisabled, {
		command: "table.shading",
		none: { label: t("fill.no-fill"), run: () => give({ colour: "none" }) },
		moreLabel: t("fill.more-colours"),
		current,
	});
	const picture: MenuAction = {
		label: t("fill.picture"),
		run: () => void requestFillPicture(host.openware, host.session, "table.shading"),
	};
	const gradient = gradientMenu({
		disabled,
		fill: shadingShown,
		give: (variation, dark) => give({ gradient: variation, dark }),
		more: [],
	});
	const texture: Submenu = {
		label: t("fill.texture"),
		items: textureGallery((name) => give({ texture: name })),
	};
	const eyedropper = pickAction(disabled, current, (colour) => give({ colour }));
	return {
		label: t("table.shading"),
		disabled,
		items: [...colours, none, more, eyedropper, picture, gradient, texture],
	};
}

/** The borders that Table > Borders draws with the pen. */
function bordersMenu({ session }: Host, isDisabled: (command: string) => boolean): Submenu {
	return {
		label: t("table.borders"),
		disabled: isDisabled("table.borders"),
		items: BORDER_NAMES.map((border) => ({
			label: t(`table-border.${border}`),
			picture: () => <BorderPicture border={border} />,
			run: () => runCommand(session, "table.borders", { border }),
		})),
	};
}

/** What Table > Effects offers: bevels for cells, and shadows and reflections for the table. */
function tableEffectsMenu({ session }: Host, isDisabled: (command: string) => boolean): Submenu {
	const effect = (name: TableEffect): Submenu => ({
		label: t(`format-shape.${name}`),
		disabled: isDisabled(`table.${name}`),
		items: effectGallery({
			gallery: EFFECT_KINDS[name],
			shown: tableEffectShown(name),
			picture: ({ element }) => <EffectPicture effect={element} />,
			choose: (preset) => runCommand(session, `table.${name}`, { [name]: preset }),
		}),
	});
	const bevel: Submenu = {
		label: t("table.cell-bevel"),
		disabled: isDisabled("table.cell-bevel"),
		items: effectGallery({
			gallery: CELL_BEVELS,
			shown: bevelShown(),
			picture: ({ element }) => <BevelPicture bevel={element} />,
			choose: (preset) => runCommand(session, "table.cell-bevel", { bevel: preset }),
		}),
	};
	return { label: t("table.effects"), items: [bevel, effect("shadow"), effect("reflection")] };
}

/** The submenus that set the pen of Borders. */
function penMenus({ session }: Host): Submenu[] {
	const { pen } = tableTools();
	const styles = PEN_STYLE_NAMES.map((style) => ({
		label: t(`pen-style.${style}`),
		isChoice: true,
		checked: style === pen.style,
		picture: () => <LinePicture settings={{ dash: PEN_STYLES[style] }} />,
		run: () => runCommand(session, "table.pen-style", { style }),
	}));
	const weights = PEN_WEIGHTS.map((weight) => ({
		label: t("table.points", { weight }),
		isChoice: true,
		checked: weight === pen.weight,
		picture: () => <LinePicture settings={{ width: weight }} />,
		run: () => runCommand(session, "table.pen-weight", { weight }),
	}));
	const give = (chosen: ChosenColour) => runCommand(session, "table.pen-colour", { ...chosen });
	const current = () => ({ colour: pen.colour.hex, transparency: pen.colour.transparency });
	const colours = [
		...settingColours(current, give),
		pickAction(false, current, (colour) => give({ colour, transparency: 0 })),
	];
	return [
		{ label: t("table.pen-style"), items: styles },
		{ label: t("table.pen-weight"), items: weights },
		{ label: t("table.pen-colour"), items: colours },
	];
}

/** What the Table menu offers. */
function tableMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const action = commandRunner(host, isDisabled);
	const cells = cellActions(host, isDisabled);
	return [
		cells.select,
		cells.insert,
		{
			label: t("table.delete-menu"),
			items: [cells.deleteColumns, cells.deleteRows, cells.deleteTable],
		},
		cells.merge,
		cells.split,
		{ label: t("table.distribute-rows"), ...action("table.distribute-rows") },
		{ label: t("table.distribute-columns"), ...action("table.distribute-columns") },
		...cellTextMenus(host, isDisabled),
		{
			label: t("table.style-options"),
			items: STYLE_OPTIONS.map((option) => ({
				label: t(`table.${option.name}`),
				checked: hasOption(option),
				...action(`table.${option.name}`),
			})),
		},
		tableStyleMenu(host, isDisabled),
		shadingMenu(host, isDisabled),
		bordersMenu(host, isDisabled),
		tableEffectsMenu(host, isDisabled),
		...penMenus(host),
		{
			label: t("table.view-gridlines"),
			checked: gridlines(),
			...action("table.view-gridlines"),
		},
		formatTableAction(),
	];
}

/** The action that asks for pictures to insert, as the Insert menu shows it. */
function picturesAction(host: Host, isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("insert.pictures"),
		disabled: isDisabled("insert.pictures"),
		run: () => void requestPictures(host),
	};
}

/** The actions on the selected pictures, by name, as the Picture menu and a picture's menu show them. */
function pictureActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	const change: MenuAction = {
		label: t("picture.change"),
		disabled: isDisabled("picture.change"),
		run: () => void requestChange(host),
	};
	const reset: Submenu = {
		label: t("picture.reset"),
		disabled: isDisabled("picture.reset"),
		items: [
			{ label: t("picture.reset"), ...action("picture.reset") },
			{ label: t("picture.reset-size"), ...action("picture.reset-size") },
		],
	};
	return { change, reset };
}

/** The ways to crop the selected picture, as the Picture menu offers them. */
function cropMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	const action = commandRunner(host, isDisabled);
	const ratio = (label: string): MenuAction => ({
		label,
		run: () => runCommand(host.session, "picture.aspect-ratio", { ratio: label }),
	});
	return {
		label: t("picture.crop"),
		disabled: isDisabled("picture.crop-to-shape"),
		items: [
			{
				label: t("picture.crop"),
				checked: croppedPicture() !== undefined,
				...action("picture.crop-mode"),
			},
			{
				label: t("picture.crop-to-shape"),
				items: shapeChoices(host, CROP_SHAPES, "picture.crop-to-shape"),
			},
			{
				label: t("picture.aspect-ratio"),
				disabled: isDisabled("picture.aspect-ratio"),
				items: (["square", "portrait", "landscape"] as const).flatMap((name) => [
					{ heading: t(`picture.${name}`) },
					...RATIOS[name].map(ratio),
				]),
			},
			{ label: t("picture.crop-fill"), ...action("picture.crop-fill") },
			{ label: t("picture.crop-fit"), ...action("picture.crop-fit") },
		],
	};
}

/** The first selected picture as a choice of a gallery draws it. */
function PicturePreview(props: { object: DrawnObject | undefined }) {
	return <Show when={props.object}>{(object) => <ObjectPicture object={object()} />}</Show>;
}

/** A percentage as the names of corrections write it, such as +20. */
function signed(value: number): string {
	return value > 0 ? `+${value}` : String(value);
}

/** What the label of a value of sharpness calls it. */
function sharpnessLabel(sharpness: number): string {
	const percent = Math.abs(sharpness);
	return t(sharpness < 0 ? "picture.soften" : "picture.sharpen", { percent });
}

/** Makes the choices of a gallery that `command` gives the selected pictures, each drawn on the first of them. */
function adjustmentChoices({ session }: Host, command: string) {
	const hex = backgroundHex();
	const shown: Readonly<Record<string, number>> = { ...adjustmentsShown() };
	return (label: string, given: Parameters<typeof adjustmentPreview>[0]) => ({
		label,
		hex,
		checked: Object.entries(given).every(([name, value]) => shown[name] === value),
		picture: () => <PicturePreview object={adjustmentPreview(given)} />,
		run: () => runCommand(session, command, { ...given }),
	});
}

/** The galleries of Corrections: how sharp a picture is, and its brightness beside its contrast. */
function correctionGalleries(host: Host): MenuEntry[] {
	const choice = adjustmentChoices(host, "picture.corrections");
	const lights = PRESET_VALUES.contrast.map((contrast) =>
		PRESET_VALUES.brightness.map((brightness) => {
			const label = t("picture.brightness-contrast-preset", {
				brightness: signed(brightness),
				contrast: signed(contrast),
			});
			return choice(label, { brightness, contrast });
		}),
	);
	return [
		{
			label: t("picture.sharpen-soften"),
			rows: [
				PRESET_VALUES.sharpness.map((sharpness) =>
					choice(sharpnessLabel(sharpness), { sharpness }),
				),
			],
		},
		{ label: t("picture.brightness-contrast"), rows: lights },
	];
}

/** The galleries of Colour that change a picture's own colours. */
function colourGalleries(host: Host): MenuEntry[] {
	const choice = adjustmentChoices(host, "picture.colour");
	const saturations = PRESET_VALUES.saturation.map((saturation) =>
		choice(t("picture.saturation-preset", { percent: saturation }), { saturation }),
	);
	const tones = PRESET_VALUES.temperature.map((temperature) =>
		choice(t("picture.temperature-preset", { kelvin: temperature }), { temperature }),
	);
	// In one row the tones would be wider than the room beside the menu that holds them.
	const across = saturations.length;
	const toneRows = [tones.slice(0, across), tones.slice(across)];
	return [
		{ label: t("picture.colour-saturation"), rows: [saturations] },
		{ label: t("picture.colour-tone"), rows: toneRows },
	];
}

/** The gallery of transparencies. */
function transparencyGallery(host: Host): MenuEntry[] {
	const choice = adjustmentChoices(host, "picture.transparency");
	const rows = [
		PRESET_VALUES.transparency.map((transparency) =>
			choice(t("picture.transparency-preset", { percent: transparency }), { transparency }),
		),
	];
	return [{ label: t("picture.transparency"), rows }];
}

/** What the gallery calls a recolour. */
function recolourLabel(look: RecolourChoice["look"]): string {
	switch (look.kind) {
		case "none":
			return t("picture.no-recolour");
		case "black-and-white":
			return t("picture.black-and-white", { percent: look.percent });
		case "dark":
		case "light":
			return t(`picture.recolour-${look.kind}`, { colour: t(THEME_COLOURS[look.colour].label) });
		default:
			return t(`picture.${look.kind}`);
	}
}

/** The gallery of recolours, and the colours of which a picture can take the shades. */
function recolourMenu({ session }: Host): MenuEntry[] {
	const hex = backgroundHex();
	const shown = recolourShown();
	const rows = RECOLOURS.map((row) =>
		row.map(({ name, look, element }) => ({
			label: recolourLabel(look),
			hex,
			checked: shown === name,
			picture: () => <PicturePreview object={recolourPreview(element)} />,
			run: () => runCommand(session, "picture.recolour", { recolour: name }),
		})),
	);
	const choose = ({ colour }: ChosenColour) =>
		runCommand(session, "picture.recolour", { recolour: "More Variations", colour });
	return [
		{ label: t("picture.recolour"), rows },
		{
			label: t("picture.more-variations"),
			items: settingColours(() => ({ colour: "#FFFFFF", transparency: 0 }), choose),
		},
	];
}

/** The submenus of the Picture menu that adjust the image, by name. */
function pictureAdjustMenus(host: Host, isDisabled: (command: string) => boolean) {
	const options = (label: string, section: AdjustmentSectionName): MenuAction => ({
		label,
		run: () => openTaskPane("format-shape", section),
	});
	const setTransparent: MenuAction = {
		label: t("picture.set-transparent-colour"),
		disabled: isDisabled("picture.set-transparent-colour"),
		run: () => setPickingColour(true),
	};
	const corrections: Submenu = {
		label: t("picture.corrections"),
		disabled: isDisabled("picture.corrections"),
		items: [
			...correctionGalleries(host),
			options(t("picture.corrections-options"), "picture-corrections"),
		],
	};
	const colour: Submenu = {
		label: t("picture.colour"),
		disabled: isDisabled("picture.colour"),
		items: [
			...colourGalleries(host),
			...recolourMenu(host),
			setTransparent,
			options(t("picture.colour-options"), "picture-colour"),
		],
	};
	const transparency: Submenu = {
		label: t("picture.transparency"),
		disabled: isDisabled("picture.transparency"),
		items: [
			...transparencyGallery(host),
			options(t("picture.transparency-options"), "picture-transparency"),
		],
	};
	return { corrections, colour, transparency };
}

/** The action that opens the Format Picture pane, or closes it. */
function formatPictureAction(host: Host, isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("picture.format"),
		...commandRunner(host, isDisabled)("picture.format-pane"),
	};
}

/** The gallery of picture styles, each drawn on the selected picture. */
function pictureStyleMenu({ session }: Host, isDisabled: (command: string) => boolean): Submenu {
	const hex = backgroundHex();
	const rows = PICTURE_STYLES.map((row) =>
		row.map((style) => ({
			label: t(style.label),
			hex,
			picture: () => <PicturePreview object={stylePreview(style)} />,
			run: () => runCommand(session, "picture.style", { style: style.name }),
		})),
	);
	const label = t("picture.styles");
	return { label, disabled: isDisabled("picture.style"), items: [{ label, rows }] };
}

/** What Picture Border offers, in the Picture menu and in a picture's menu. */
function pictureBorderMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	const give = (args: Arguments) => runCommand(host.session, "picture.border", args);
	const disabled = isDisabled("picture.border");
	const { colours, none, more } = paintActions(host, isDisabled, {
		command: "picture.border",
		none: { label: t("outline.no-outline"), disabled, run: () => give({ colour: "none" }) },
		moreLabel: t("outline.more-colours"),
		current: outlineColour,
	});
	const eyedropper = pickAction(disabled, outlineColour, (colour) => give({ colour }));
	const { weight, sketched, dashes } = lineMenus(host, (given) => give(borderArguments(given)));
	return {
		label: t("picture.border"),
		disabled,
		items: [...colours, none, more, eyedropper, weight, sketched, dashes],
	};
}

/** The names that picture.effects takes for the effects that Shape Effects gives too. */
const PICTURE_EFFECT_NAMES = {
	shadow: "Shadow",
	reflection: "Reflection",
	glow: "Glow",
	"soft-edges": "Soft Edges",
} as const satisfies Readonly<Record<EffectName, PictureEffectName>>;

/** What Picture > Picture Effects offers. */
function pictureEffectsMenu(host: Host, isDisabled: (command: string) => boolean): Submenu {
	const give = (effect: PictureEffectName, preset: string) =>
		runCommand(host.session, "picture.effects", { effect, preset });
	const depth = (
		effect: "Preset" | "Bevel" | "3-D Rotation",
		label: string,
		options: MenuAction,
	) => ({
		label,
		items: [
			...effectGallery({
				gallery: PICTURE_EFFECTS[effect],
				shown: pictureEffectShown(effect),
				picture: ({ element }) => <PicturePreview object={effectPreview(effect, element)} />,
				choose: (preset) => give(effect, preset),
			}),
			options,
		],
	});
	const formatOptions = effectOptions(host, t("shape-effects.3-d-options"), "3-d-format");
	const rotationOptions = effectOptions(
		host,
		t("shape-effects.3-d-rotation-options"),
		"3-d-rotation",
	);
	return {
		label: t("picture.effects"),
		disabled: isDisabled("picture.effects"),
		items: [
			depth("Preset", t("picture.preset"), formatOptions),
			...effectMenus(host, (name, given) =>
				give(
					PICTURE_EFFECT_NAMES[name],
					"size" in given ? softEdgesName(given.size) : given.preset,
				),
			),
			depth("Bevel", t("shape-effects.bevel"), formatOptions),
			depth("3-D Rotation", t("format-shape.3-d-rotation"), rotationOptions),
		],
	};
}

/** What the Picture menu offers. */
function pictureMenu(
	host: Host,
	{ change, reset }: ReturnType<typeof pictureActions>,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const { corrections, colour, transparency } = pictureAdjustMenus(host, isDisabled);
	return [
		corrections,
		colour,
		unavailable(t("picture.artistic-effects")),
		transparency,
		unavailable(t("picture.compress")),
		change,
		reset,
		pictureStyleMenu(host, isDisabled),
		pictureBorderMenu(host, isDisabled),
		pictureEffectsMenu(host, isDisabled),
		unavailable(t("picture.layout")),
		cropMenu(host, isDisabled),
		formatPictureAction(host, isDisabled),
	];
}

/** What a right-click on an object offers for its group and its place in the drawing order. */
function placingMenus({ order, groups }: ReturnType<typeof arrangeActions>): MenuEntry[] {
	const grouping = Object.values(groups);
	return [
		{
			label: groups.group.label,
			disabled: grouping.every(({ disabled }) => disabled),
			items: grouping,
		},
		{ label: order.toFront.label, items: [order.toFront, order.forward] },
		{ label: order.toBack.label, items: [order.toBack, order.backward] },
	];
}

/** The action of an object's menu that opens the Alt Text pane for it. */
function altTextAction({ session }: Host, isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("object.alt-text"),
		disabled: isDisabled("review.alt-text-pane"),
		run: () => runCommand(session, "review.alt-text-pane", { on: true }),
	};
}

/** The names of the actions that make an object the default for new ones, by what it is. */
const DEFAULT_NAMES = {
	shape: "shape.set-default",
	line: "shape.set-default-line",
	"text-box": "shape.set-default-text-box",
} as const;

/** The action that makes the selected shape, line or text box the default for new ones. */
function setDefaultAction(host: Host, isDisabled: (command: string) => boolean): MenuAction {
	const kind = defaultKind() ?? "shape";
	const command = kind === "text-box" ? "shape.set-default-text-box" : "shape.set-default";
	return { label: t(DEFAULT_NAMES[kind]), ...commandRunner(host, isDisabled)(command) };
}

/** What a right-click on an object that is no picture offers. */
function objectContextMenu(
	host: Host,
	actions: Pick<ReturnType<typeof frameActions>, "edits" | "arranging" | "links">,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	return [
		...Object.values(actions.edits().clipboard),
		editPointsAction(host, isDisabled),
		...placingMenus(actions.arranging()),
		...actions.links().context,
		setDefaultAction(host, isDisabled),
		...Object.values(paneActions(host, isDisabled)),
		altTextAction(host, isDisabled),
		unavailable(t("review.new-comment")),
	];
}

/** What a right-click on a picture offers. */
function pictureContextMenu(
	host: Host,
	actions: Pick<ReturnType<typeof frameActions>, "edits" | "arranging" | "links" | "picture">,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	return [
		...Object.values(actions.edits().clipboard),
		actions.picture().change,
		{ label: t("picture.crop"), ...commandRunner(host, isDisabled)("picture.crop-mode") },
		pictureBorderMenu(host, isDisabled),
		...placingMenus(actions.arranging()),
		...actions.links().context,
		unavailable(t("picture.save-as")),
		altTextAction(host, isDisabled),
		paneActions(host, isDisabled).size,
		formatPictureAction(host, isDisabled),
		unavailable(t("review.new-comment")),
	];
}

/** What a right-click offers for the objects of a slide, and what it offers to make one the default while its text is edited. */
function objectMenus(
	host: Host,
	actions: ReturnType<typeof frameActions>,
	isDisabled: (command: string) => boolean,
) {
	return {
		setDefault: setDefaultAction(host, isDisabled),
		picture: pictureContextMenu(host, actions, isDisabled),
		object: objectContextMenu(host, actions, isDisabled),
		cell: cellContextMenu(host, isDisabled),
	};
}

/** A theme or variant as the Design menu offers it. `args` is what its command takes for it. */
interface DesignChoice {
	readonly label: string;
	readonly isCurrent: boolean;
	readonly look: ComponentProps<typeof ThemePicture>["look"];
	readonly args: Readonly<Record<string, unknown>>;
}

/** An item that applies a theme or variant to all slides, and by a right-click to the selected ones too. */
function designChoice(
	{ session }: Host,
	command: "design.theme" | "design.variant",
	{ label, isCurrent, look, args }: DesignChoice,
): MenuAction {
	const apply = (slides: "all" | "selected") => () =>
		runCommand(session, command, { ...args, slides });
	return {
		label,
		checked: isCurrent,
		isChoice: true,
		picture: () => <ThemePicture look={look} />,
		ways: {
			label,
			items: [
				{ label: t("design.apply-to-all"), run: apply("all") },
				{ label: t("design.apply-to-selected"), run: apply("selected") },
			],
		},
		run: apply("all"),
	};
}

/** The sizes that the Design menu offers for the slides, and the dialog for any other. */
function slideSizeMenu({ session }: Host, isDisabled: (command: string) => boolean): Submenu {
	const sizes = menuSizes().map(({ label, command, isCurrent }) => ({
		label,
		checked: isCurrent,
		isChoice: true,
		run: () => runCommand(scalingSession(session), command),
	}));
	return {
		label: t("design.slide-size"),
		disabled: isDisabled("design.slide-size"),
		items: [...sizes, { label: t("slide-size.custom-size"), run: slideSizeDialog.open }],
	};
}

/** The items of a menu under Custom, or none while there are none. */
function customItems(items: readonly MenuAction[]): MenuEntry[] {
	return items.length === 0 ? [] : [{ heading: t("theme-schemes.custom") }, ...items];
}

/** The submenus of the Design and Slide Master menus that give the theme other colours, fonts and effects. */
function schemeMenus({ session }: Host, isDisabled: (command: string) => boolean): Submenu[] {
	const [colours, fonts, effects] = [colourChoices(), fontChoices(), effectChoices()];
	const choice = (command: string, scheme: string, current: string | undefined) => ({
		label: scheme,
		checked: scheme === current,
		isChoice: true,
		run: () => runCommand(session, command, { scheme }),
	});
	const colourItem = (scheme: (typeof colours.custom)[number]): MenuAction => ({
		...choice("design.colours", scheme.name, colours.current),
		picture: () => <ColourSchemePicture colours={scheme.colours} />,
	});
	const fontItem = (scheme: (typeof fonts.custom)[number]): MenuAction => ({
		...choice("design.fonts", scheme.name, fonts.current),
		picture: () => <FontSchemePicture heading={scheme.heading} body={scheme.body} />,
	});
	return [
		{
			label: t("design.colours"),
			disabled: isDisabled("design.colours"),
			items: [
				...colours.builtIn.map((scheme) => ({
					...colourItem(scheme),
					label: t(`theme.${scheme.name}`),
				})),
				...customItems(colours.custom.map(colourItem)),
				{ label: t("theme-schemes.customise-colours"), run: themeColoursDialog.open },
			],
		},
		{
			label: t("design.fonts"),
			disabled: isDisabled("design.fonts"),
			items: [
				...fonts.builtIn.map((scheme) => ({
					...fontItem(scheme),
					label: t(`theme.${scheme.name}`),
				})),
				...customItems(fonts.custom.map(fontItem)),
				{ label: t("theme-schemes.customise-fonts"), run: themeFontsDialog.open },
			],
		},
		{
			label: t("design.effects"),
			disabled: isDisabled("design.effects"),
			items: effects.builtIn.map((scheme) => ({
				...choice("design.effects", scheme, effects.current),
				label: t(`theme-schemes.effect.${scheme}`),
				picture: () => <EffectSchemePicture scheme={scheme} />,
			})),
		},
	];
}

/** What the Design menu offers. */
function designMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const themes = themeChoices().map(({ name, ...choice }) =>
		designChoice(host, "design.theme", {
			...choice,
			label: t(`theme.${name}`),
			args: { theme: name },
		}),
	);
	const variants = variantChoices().map(({ variant, ...choice }) =>
		designChoice(host, "design.variant", {
			...choice,
			label: t("design.variant", { number: variant }),
			args: { variant },
		}),
	);
	return [
		{
			label: t("design.themes"),
			disabled: isDisabled("design.theme"),
			items: [
				...themes,
				unavailable(t("design.browse-themes")),
				unavailable(t("design.save-theme")),
			],
		},
		{
			label: t("design.variants"),
			disabled: isDisabled("design.variant"),
			items: variants,
		},
		...schemeMenus(host, isDisabled),
		unavailable(t("design.background-styles")),
		backgroundAction(isDisabled),
		slideSizeMenu(host, isDisabled),
	];
}

/** What the Transitions menu offers. */
function transitionsMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const action = commandRunner(host, isDisabled);
	const disabled = isDisabled("transition.apply");
	const unlisted = unlistedTransition();
	const choice = (label: string, checked: boolean, transition: string): MenuAction => ({
		label,
		checked,
		isChoice: true,
		disabled,
		run: () => runCommand(host.session, "transition.apply", { transition }),
	});
	const groups = transitionChoices().map(({ group, transitions }) => ({
		label: t(`transition.group.${group}`),
		disabled,
		items: transitions.map(({ name, isChosen }) =>
			choice(t(`transition.name.${name}`), isChosen, name),
		),
	}));
	const options = optionChoices().map(({ option, isChosen }) => ({
		label: t(`transition.option.${option}`),
		checked: isChosen,
		isChoice: true,
		run: () => runCommand(host.session, "transition.effect-option", { option }),
	}));
	return [
		{ label: t("transition.preview"), ...action("transition.preview") },
		{
			...unavailable(t("transition.existing")),
			checked: unlisted === "existing",
			isChoice: true,
		},
		choice(t("transition.none"), unlisted === "none", "None"),
		...groups,
		{
			label: t("transition.effect-options"),
			disabled: isDisabled("transition.effect-option"),
			items: options,
		},
		{
			label: t("transition.timing"),
			disabled: isDisabled("transition.timing"),
			run: timingDialog.open,
		},
		{ label: t("transition.apply-all"), ...action("transition.apply-all") },
	];
}

/** The items of a menu for one of several choices, named as `labelOf` tells. */
function choiceItems<Name extends string>(
	choices: readonly { name: Name; isChosen: boolean; isDisabled?: boolean }[],
	labelOf: (name: Name) => string,
	choose: (name: Name) => void,
): MenuAction[] {
	return choices.map(({ name, isChosen, isDisabled = false }) => ({
		label: labelOf(name),
		checked: isChosen,
		isChoice: true,
		disabled: isDisabled,
		run: () => choose(name),
	}));
}

/** The menus of the effects that the selected objects can have, one for each class, with the dialog of all of them last. */
function animationMenus({ session }: Host, disabled: boolean): MenuEntry[] {
	return EFFECT_CLASSES.map((kind) => {
		const effects = choiceItems(
			animationChoices(kind),
			(name) => effectLabel("effect", name),
			(effect) => runCommand(session, "animation.apply", { class: kind, effect }),
		);
		const more = { label: t(`animation.more-${kind}`), run: effectDialogs[kind].open };
		return { label: t(`animation.${kind}`), disabled, items: [...effects, more] };
	});
}

/** The menu of the options of the selected effect. */
function animationOptionsMenu(
	{ session }: Host,
	isDisabled: (command: string) => boolean,
): MenuEntry {
	return {
		label: t("animation.effect-options"),
		disabled: isDisabled("animation.effect-option"),
		items: choiceItems(
			animationOptions(),
			(name) => effectLabel("option", name),
			(option) => runCommand(session, "animation.effect-option", { option }),
		),
	};
}

/** The menu of when the selected effect starts. */
function animationStartMenu(
	{ session }: Host,
	isDisabled: (command: string) => boolean,
): MenuEntry {
	const shown = shownTiming()?.start;
	const starts = Object.values(START_NAMES).map((name) => ({ name, isChosen: name === shown }));
	return {
		label: t("animation.start"),
		disabled: isDisabled("animation.start"),
		items: choiceItems(
			starts,
			(name) => t(`animation.start.${name}`),
			(start) => runCommand(session, "animation.start", { start }),
		),
	};
}

/** What the Animations menu offers. */
function animationsMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const action = commandRunner(host, isDisabled);
	const disabled = isDisabled("animation.apply");
	return [
		{ label: t("animation.preview"), ...action("animation.preview") },
		{
			label: t("animation.none"),
			checked: isWithoutEffect(),
			isChoice: true,
			disabled,
			run: () => runCommand(host.session, "animation.apply", { effect: "None" }),
		},
		...animationMenus(host, disabled),
		unavailable(t("animation.motion-paths")),
		animationOptionsMenu(host, isDisabled),
		unavailable(t("animation.more-options")),
		animationStartMenu(host, isDisabled),
		unavailable(t("animation.move-earlier")),
		unavailable(t("animation.move-later")),
		unavailable(t("animation.add")),
		unavailable(t("animation.trigger")),
		unavailable(t("animation.painter")),
		{
			label: t("animation.pane"),
			checked: taskPane() === "animation-pane",
			...action("animation.pane"),
		},
	];
}

/** The ways to start the show, as the Slide Show menu, Present and the status bar show them, and their keys, with those that browsers leave to the page. */
function showActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	const beginning: MenuAction = {
		label: t("show.beginning"),
		shortcut: "F5",
		...action("show.from-beginning"),
	};
	const current: MenuAction = {
		label: t("show.current"),
		shortcut: "Shift+F5",
		...action("show.from-current"),
	};
	const keys: Shortcut[] = [
		beginning,
		current,
		{ ...beginning, shortcut: "Ctrl+F5" },
		{ ...current, shortcut: "Ctrl+Shift+F5" },
	];
	return { beginning, current, keys };
}

/** What the Slide Show menu offers. */
function showMenu(
	{ beginning, current }: ReturnType<typeof showActions>,
	hide: MenuAction,
): MenuEntry[] {
	return [
		beginning,
		current,
		unavailable(t("show.presenter-view")),
		unavailable(t("show.custom")),
		unavailable(t("show.set-up")),
		hide,
		unavailable(t("show.rehearse")),
		unavailable(t("show.use-timings")),
	];
}

/** The action that shows or hides the notes pane, as the View menu and the status bar show it. */
function notesAction(
	{ session }: Host,
	isShown: boolean,
	isDisabled: (command: string) => boolean,
): MenuAction {
	return {
		label: t("notes.name"),
		shortcut: "Shift+Alt+N",
		checked: isShown,
		disabled: isDisabled("view.notes"),
		run: () => runCommand(session, "view.notes"),
	};
}

/** The action that shows or hides the thumbnail pane, as the View menu shows it. */
function thumbnailsAction(host: Host, isDisabled: (command: string) => boolean): MenuAction {
	return {
		label: t("view.thumbnails"),
		shortcut: "Ctrl+\\",
		checked: shownParts().includes("thumbnails"),
		...commandRunner(host, isDisabled)("view.thumbnails"),
	};
}

/** The keys that move the focus between the parts of the window. */
function paneKeys(host: Host, isDisabled: (command: string) => boolean): Shortcut[] {
	const action = commandRunner(host, isDisabled);
	const next = action("view.next-pane");
	const previous = action("view.previous-pane");
	return [
		{ shortcut: "Ctrl+F6", ...next },
		{ shortcut: "F6", ...next },
		{ shortcut: "Ctrl+Shift+F6", ...previous },
		{ shortcut: "Shift+F6", ...previous },
	];
}

/** The actions on the zoom of the view that shows, by name, as the View menu and the status bar show them. */
function zoomActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	const zoomIn = { label: t("view.zoom-in"), shortcut: "Ctrl+=", ...action("view.zoom-in") };
	const zoomOut = { label: t("view.zoom-out"), shortcut: "Ctrl+-", ...action("view.zoom-out") };
	const choose = {
		label: t("view.zoom"),
		disabled: isDisabled("view.zoom"),
		run: zoomDialog.open,
	};
	const fit = { label: t("view.fit-to-window"), shortcut: "Ctrl+Alt+O", ...action("view.fit") };
	return { zoomIn, zoomOut, choose, fit };
}

/** The actions on what helps to place objects on a slide, as the View menu and the slide's own menu show them. */
function placingActions(host: Host, isDisabled: (command: string) => boolean) {
	const action = commandRunner(host, isDisabled);
	return {
		ruler: { label: t("view.ruler"), checked: hasRulers(), ...action("view.ruler") },
		gridlines: {
			label: t("view.gridlines"),
			shortcut: "Shift+F9",
			checked: hasGridlines(),
			...action("view.gridlines"),
		},
		guides: {
			label: t("view.guides"),
			shortcut: "Alt+F9",
			checked: shownGuides().length > 0,
			...action("view.guides"),
		},
		settings: {
			label: t("view.grid-settings"),
			disabled: isDisabled("view.grid-settings"),
			run: gridDialog.open,
		},
	};
}

/** The actions that add a drawing guide at the slide's centre. */
function addGuideActions({ session }: Host): MenuAction[] {
	const add = (label: string, orientation: string): MenuAction => ({
		label,
		run: () => runCommand(session, "view.add-guide", { orientation }),
	});
	return [add(t("guide.add-vertical"), "vertical"), add(t("guide.add-horizontal"), "horizontal")];
}

/** What a right-click on the drawing guide at a place among those shown offers. */
function guideMenu(host: Host, index: number): MenuEntry[] {
	const guide = shownGuides()[index];
	const remove = () => {
		if (guide === undefined) return;
		const { orientation, position } = guide;
		runCommand(host.session, "view.delete-guide", { orientation, at: position });
	};
	return [{ label: t("guide.delete"), run: remove }, ...addGuideActions(host)];
}

/** What a right-click on an empty part of the slide offers after Paste. */
function slideContextMenu(
	host: Host,
	{ ruler, gridlines, guides, settings }: ReturnType<typeof placingActions>,
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const areSmart = smartGuides();
	const smart: MenuAction = {
		label: t("grid.smart-guides"),
		checked: areSmart,
		disabled: isDisabled("view.grid-settings"),
		run: () => runCommand(host.session, "view.grid-settings", { smartGuides: !areSmart }),
	};
	const items = [gridlines, guides, smart, ...addGuideActions(host), settings];
	return [ruler, { label: t("grid.title"), items }, backgroundAction(isDisabled)];
}

/** What the Review menu offers. */
function reviewMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	const action = commandRunner(host, isDisabled);
	return [
		unavailable(t("review.new-comment")),
		unavailable(t("review.show-comments")),
		unavailable(t("review.previous-comment")),
		unavailable(t("review.next-comment")),
		unavailable(t("review.delete-comment")),
		{ label: t("review.check-accessibility"), ...action("review.check-accessibility") },
		{
			label: t("review.reading-order-pane"),
			checked: taskPane() === "reading-order",
			...action("review.reading-order-pane"),
		},
		{
			label: t("object.alt-text"),
			checked: taskPane() === "alt-text",
			...action("review.alt-text-pane"),
		},
		unavailable(t("review.autocorrect")),
	];
}

/** What the View menu offers: the views, what shows beside the slide, its colours and its zoom. */
function viewMenu(
	{ session }: Host,
	{
		placing,
		panes,
		zoom,
	}: {
		placing: ReturnType<typeof placingActions>;
		panes: readonly MenuAction[];
		zoom: ReturnType<typeof zoomActions>;
	},
	isDisabled: (command: string) => boolean,
): MenuEntry[] {
	const choice = (name: View): MenuAction => ({
		label: t(`view.${name}`),
		checked: view() === name,
		isChoice: true,
		disabled: isDisabled(`view.${name}`),
		run: () => runCommand(session, `view.${name}`),
	});
	return [
		choice("normal"),
		choice("outline"),
		choice("slide-sorter"),
		choice("notes-page"),
		choice("reading"),
		choice("slide-master"),
		unavailable(t("view.handout-master")),
		unavailable(t("view.notes-master")),
		...Object.values(placing),
		...panes,
		unavailable(t("view.colour")),
		unavailable(t("view.greyscale")),
		unavailable(t("view.black-and-white")),
		...Object.values(zoom),
	];
}

/** What the Slide Master menu offers, in Slide Master view. */
function slideMasterMenu(host: Host, isDisabled: (command: string) => boolean): MenuEntry[] {
	return [
		unavailable(t("master.insert-master")),
		unavailable(t("master.insert-layout")),
		unavailable(t("master.delete")),
		unavailable(t("master.rename")),
		unavailable(t("master.preserve")),
		unavailable(t("master.layout")),
		unavailable(t("master.insert-placeholder")),
		unavailable(t("master.title")),
		unavailable(t("master.footers")),
		unavailable(t("design.themes")),
		...schemeMenus(host, isDisabled),
		unavailable(t("design.background-styles")),
		unavailable(t("master.hide-graphics")),
		backgroundAction(isDisabled),
		unavailable(t("design.slide-size")),
		{ label: t("master.close"), ...commandRunner(host, isDisabled)("master.close") },
	];
}

/** The keys that move between slides: those of the show in Reading View, which Escape ends. */
function moveKeys(session: Host["session"]): Shortcut[] {
	const isReading = view() === "reading";
	const [next, previous] = isReading
		? ["show.next", "show.previous"]
		: ["slide.next", "slide.previous"];
	const end = {
		shortcut: "Escape",
		run: () => runCommand(session, "view.reading", { on: false }),
	};
	return [
		{ shortcut: "PageDown", run: () => runCommand(session, next) },
		{ shortcut: "PageUp", run: () => runCommand(session, previous) },
		...(isReading ? [end] : []),
	];
}

/** The actions on what is selected and on the zoom. */
interface KeyedActions {
	readonly arranging: ReturnType<typeof arrangeActions>;
	readonly edits: ReturnType<typeof editActions>;
	readonly zoom: ReturnType<typeof zoomActions>;
}

/** The keys of the frame besides those of menus as they are: of actions that wait for a selection or have several keys, and those that no menu shows, for moving between slides, editing the selected object's text, taking back the choice of a shape or the Format Painter, and turning the selected objects. */
function frameKeys(
	{ session }: Host,
	{ arranging, edits, zoom }: KeyedActions,
	isDisabled: (command: string) => boolean,
): Shortcut[] {
	const turn = (shortcut: string, direction: "right" | "left"): Shortcut => ({
		shortcut,
		disabled: isDisabled("object.rotate-step"),
		run: () => runCommand(session, "object.rotate-step", { direction }),
	});
	const takeBack = { shortcut: "Escape", run: () => runCommand(session, "select.none") };
	return [
		// Takes these back wherever the focus is. Else the part that has the focus answers it.
		...(chosenShape() !== null || isPainting() ? [takeBack] : []),
		...actionsIn(arranging.order, arranging.groups),
		arranging.pane,
		{ ...arranging.pane, shortcut: "Alt+F10" },
		...historyKeys(edits.history),
		...selectionKeys(edits.selection),
		...formattingKeys(edits.formatting),
		...zoomKeys(zoom),
		turn("Alt+Right", "right"),
		turn("Alt+Left", "left"),
		...moveKeys(session),
		{
			shortcut: "F2",
			disabled: selectedObjects().length !== 1,
			run: () => runCommand(session, "text.edit"),
		},
	];
}

/** The actions of groups that name each of theirs. */
function actionsIn(...groups: readonly Readonly<Record<string, MenuAction>>[]): MenuAction[] {
	return groups.flatMap((group) => Object.values(group));
}

/** The keys that zoom, with the plus of a number pad and of keyboards that type it without Shift. */
function zoomKeys(zoom: ReturnType<typeof zoomActions>): Shortcut[] {
	return [...actionsIn(zoom), { ...zoom.zoomIn, shortcut: "Ctrl++" }];
}

/** The dialogs that ask for a command's settings, and need nothing of the frame but the session. */
const SETTINGS_DIALOGS = [
	PropertiesDialog,
	InsertLinkDialog,
	SlideSizeDialog,
	RenameSectionDialog,
	ThemeFontsDialog,
	ZoomDialog,
	DemoteDialog,
	GridDialog,
	EffectDialogs,
] as const;

/** The dialogs that commands and questions open. */
function Dialogs(props: { host: Host }) {
	return (
		<>
			<SaveChangesDialog host={props.host} />
			<SaveAsDialog host={props.host} />
			<NewPresentationDialog
				openware={props.host.openware}
				session={props.host.session}
				slideView={SlideView}
				onClosed={focusText}
			/>
			<ExportPdfDialog host={props.host} onClosed={focusText} />
			<PrintDialog host={props.host} onClosed={focusText} />
			<SendProgressDialog onClosed={focusText} />
			<ColoursDialog />
			<ParagraphDialog session={props.host.session} onTabs={tabsDialog.open} onClosed={focusText} />
			<TextLayoutDialogs session={props.host.session} onClosed={focusText} />
			<FontDialog
				session={props.host.session}
				colourMenu={({ label, current, disabled, choose }) => (
					<MenuButton
						label={label}
						hasArrow
						disabled={disabled}
						entries={dialogColours(current, choose)}
					/>
				)}
				onClosed={focusEdited}
			/>
			<ThemeColoursDialog
				session={props.host.session}
				colourMenu={({ label, current, choose }) => (
					<MenuButton label={label} hasArrow entries={plainColours(current, choose)} />
				)}
				onClosed={focusText}
			/>
			<InsertSymbolDialog session={props.host.session} onClosed={focusEdited} />
			<FooterDialogs session={props.host.session} onClosed={focusEdited} />
			<For each={SETTINGS_DIALOGS}>
				{(SettingsDialog) => <SettingsDialog session={props.host.session} onClosed={focusText} />}
			</For>
			<TableSizeDialog
				session={props.host.session}
				title={t("table.insert")}
				dialog={tableDialog}
				command="table.insert"
				usual={NEW_TABLE}
				onClosed={focusText}
			/>
			<TableSizeDialog
				session={props.host.session}
				title={t("table.split-cells")}
				dialog={splitDialog}
				command="table.split-cells"
				usual={USUAL_SPLIT}
				onClosed={focusText}
			/>
			<TimingDialog
				openware={props.host.openware}
				session={props.host.session}
				onClosed={focusText}
			/>
			<BulletsDialog
				openware={props.host.openware}
				session={props.host.session}
				colourMenu={(current, choose) => (
					<MenuButton label={t("list.colour")} hasArrow entries={dialogColours(current, choose)} />
				)}
				onClosed={focusText}
			/>
		</>
	);
}

/** The menus of the menu bar, in order. */
const MENUS = [
	"slide-master",
	"file",
	"edit",
	"slide",
	"format",
	"arrange",
	"insert",
	"design",
	"transitions",
	"animations",
	"slide-show",
	"review",
	"view",
	"picture",
	"table",
] as const;

type BarMenus = Record<(typeof MENUS)[number], readonly MenuEntry[] | null>;

/** What each menu of the menu bar offers, or null for one that does not show now. */
function barMenus(
	host: Host,
	actions: ReturnType<typeof frameActions>,
	{ alignTo, selectAll }: { alignTo: SlidesSessionState["alignTo"]; selectAll: MenuAction },
	isDisabled: (command: string) => boolean,
): BarMenus {
	const { files, print, slides, edits, arranging, shapes } = actions;
	const { textBox, links, pictures, picture, notes, thumbnails, placing, zoom, show } = actions;
	return {
		"slide-master": view() === "slide-master" ? slideMasterMenu(host, isDisabled) : null,
		file: fileMenu(host, { files: files(), print: print() }, isDisabled),
		edit: editMenu(edits(), selectAll),
		slide: [...Object.values(slides()), sectionMenu(host, isDisabled)],
		format: formatMenu(host, actions, isDisabled),
		arrange: arrangeMenu(host, arranging(), alignTo, isDisabled),
		insert: insertMenu(
			host,
			{ shapes: shapes(), tables: tableItems(host) },
			{ pictures: pictures(), textBox: textBox(), link: links().insert },
			isDisabled,
		),
		design: designMenu(host, isDisabled),
		transitions: transitionsMenu(host, isDisabled),
		animations: animationsMenu(host, isDisabled),
		"slide-show": showMenu(show(), slides().hide),
		review: reviewMenu(host, isDisabled),
		view: viewMenu(
			host,
			{ placing: placing(), panes: [notes(), thumbnails()], zoom: zoom() },
			isDisabled,
		),
		picture: selectedPictures().length === 0 ? null : pictureMenu(host, picture(), isDisabled),
		table: selectedTables().length === 0 ? null : tableMenu(host, isDisabled),
	};
}

/** The id of the menu bar, which the Menu button of a phone opens. */
const MENU_BAR = "menus";

/** The menu bar, given what each menu offers, or null for one whose object is not selected or whose view does not show. */
function MenuBar(props: { menus: BarMenus }) {
	const shown = createMemo(() => MENUS.filter((name) => props.menus[name] !== null));
	return (
		<nav
			id={MENU_BAR}
			class="menu-bar slides-frame__menus"
			popover="auto"
			aria-label={t("menu.bar")}
		>
			<For each={shown()}>
				{(name) => <MenuButton label={t(`menu.${name}`)} entries={props.menus[name] ?? []} />}
			</For>
			<p class="slides-frame__document">{documentName()}</p>
		</nav>
	);
}

/** The toolbars, given the actions that menus show too. */
function Toolbars(props: {
	host: Host;
	fontBoxes: SlidesSessionState["fontBoxes"];
	quickAccess: { save: MenuAction; history: HistoryActions };
	slides: ReturnType<typeof slideActions>;
	text: ReturnType<typeof textActions>;
	alignments: ReturnType<typeof alignmentActions>;
	shapes: readonly MenuEntry[];
	textBox: MenuAction;
	pictures: MenuAction;
	paints: PaintMenus;
	present: MenuAction;
	isDisabled: (command: string) => boolean;
}) {
	const applyColour = (): MenuAction => ({
		label: t("font.colour"),
		disabled: props.isDisabled("text.font"),
		run: () => runCommand(props.host.session, "text.font-colour"),
	});
	return (
		<div class="toolbar slides-frame__toolbars">
			<button type="button" class="menu-bar__open quiet" popovertarget={MENU_BAR}>
				{t("menu.open")}
			</button>
			<QuickAccess session={props.host.session} {...props.quickAccess} />
			<span class="toolbar__divider" aria-hidden="true" />
			<div role="toolbar" aria-label={t("toolbar.slides")} class="slides-frame__toolbar">
				<IconButton action={props.slides.add} icon={SquarePlus} />
				<MenuButton
					label={props.slides.layout.label}
					icon={LayoutTemplate}
					hasArrow
					disabled={props.slides.layout.disabled ?? false}
					entries={props.slides.layout.items}
				/>
			</div>
			<span class="toolbar__divider" aria-hidden="true" />
			<FontToolbar
				session={props.host.session}
				boxes={props.fontBoxes}
				disabled={props.isDisabled("text.font")}
				actions={{ ...props.text.font, colour: applyColour() }}
				colours={fontColours(props.host)}
			/>
			<span class="toolbar__divider" aria-hidden="true" />
			<ParagraphToolbar lists={props.text.lists} alignments={props.alignments} />
			<span class="toolbar__divider" aria-hidden="true" />
			<DrawingToolbar
				shapes={props.shapes}
				textBox={props.textBox}
				picture={{ ...props.pictures, label: t("picture.insert") }}
				tables={tableItems(props.host)}
				fills={props.paints.fills}
				outlines={props.paints.outlines}
				isDisabled={props.isDisabled}
			/>
			<div class="toolbar__end">
				<button
					type="button"
					class="primary"
					disabled={props.present.disabled}
					onClick={() => props.present.run()}
				>
					{t("show.present")}
				</button>
			</div>
		</div>
	);
}

/** The status bar, with the buttons of the views and the zoom at its end. */
function Status(props: {
	session: Host["session"];
	notes: MenuAction;
	show: MenuAction;
	zoom: ReturnType<typeof zoomActions>;
	isDisabled: (command: string) => boolean;
}) {
	return (
		<StatusBar first={<SelectSeveral />}>
			<button
				type="button"
				class="quiet slides-frame__check"
				disabled={props.isDisabled("review.check-accessibility")}
				onClick={() => runCommand(props.session, "review.check-accessibility")}
			>
				{accessibilityStatus()}
			</button>
			<ViewButtons session={props.session} notes={props.notes} show={props.show} />
			<ZoomControls session={props.session} actions={props.zoom} />
		</StatusBar>
	);
}

/** What the parts of the frame work with, which follows the frame's own properties. */
function hostOf(props: { openware: Openware; session: Host["session"] }): Host {
	const host: Host = {
		get openware() {
			return props.openware;
		},
		get session() {
			return props.session;
		},
		save: () => saveFile(host),
	};
	return host;
}

/** Makes the test of whether a command does not apply now. */
function disabledTest(state: () => SlidesSessionState): (command: string) => boolean {
	const disabled = createMemo(() => new Set(state().disabled));
	return (command) => disabled().has(command);
}

/** What the parts of the frame offer, each made anew when what it shows changes. */
function frameActions(
	host: Host,
	state: () => SlidesSessionState,
	isDisabled: (command: string) => boolean,
) {
	const pressed = createMemo(() => new Set(state().pressed));
	return {
		files: createMemo(() => fileActions(host, isDisabled)),
		print: createMemo(() => printAction(isDisabled)),
		slides: createMemo(() => slideActions(host, isDisabled)),
		edits: createMemo(() => editActions(host, state().history, isDisabled)),
		text: createMemo(() => textActions(host, pressed(), isDisabled)),
		fontDialog: () => fontDialogAction(isDisabled),
		cases: createMemo(() => caseActions(host, isDisabled)),
		alignments: createMemo(() => alignmentActions(host, pressed(), isDisabled)),
		arranging: createMemo(() => arrangeActions(host, isDisabled)),
		paints: createMemo(() => paintMenus(host, isDisabled)),
		shapes: createMemo(() => shapeMenus(host, isDisabled)),
		textBox: () => textBoxAction(host, isDisabled),
		links: createMemo(() => linkActions(host, isDisabled)),
		pictures: () => picturesAction(host, isDisabled),
		picture: createMemo(() => pictureActions(host, isDisabled)),
		notes: createMemo(() => notesAction(host, state().shown.includes("notes"), isDisabled)),
		thumbnails: createMemo(() => thumbnailsAction(host, isDisabled)),
		placing: createMemo(() => placingActions(host, isDisabled)),
		zoom: createMemo(() => zoomActions(host, isDisabled)),
		show: createMemo(() => showActions(host, isDisabled)),
	};
}

/** Draws the transition between two slides of the show. */
function ShowTransition(props: Omit<ComponentProps<typeof TransitionStage>, "slideView">) {
	return <TransitionStage {...props} slideView={SlideView} />;
}

/** The slide show while it runs, which covers the frame. */
function RunningShow(props: { session: Host["session"] }) {
	createEffect(() => {
		if (!isShowing()) stopSound();
	});
	// A transition starts its sound itself. A slide without one has nothing else that does.
	const entered = createMemo(enteredSlide);
	createEffect(() => {
		const slide = entered();
		if (slide?.transition.effect === null) playSound(slide);
	});
	return (
		<Show when={isShowing()}>
			<SlideShow
				transitionView={ShowTransition}
				session={props.session}
				slideView={SlideView}
				controls={(onSeeAll) => <ShowControls session={props.session} onSeeAll={onSeeAll} />}
				onClick={(args) => void followLink(props.session, "show.click", args)}
				alert={<ProblemAlert />}
			/>
		</Show>
	);
}

/** A shortcut that does nothing, while the show covers the frame, not even what the browser would do with its keys. */
function withoutUse(shortcut: Shortcut): Shortcut {
	return { ...shortcut, disabled: true };
}

/** Whether the text of an object or the notes is being edited. */
function isEditingText(): boolean {
	return editedText() !== null || notesSelection() !== null;
}

/** Every key of the frame, none of which does anything while the show covers it. */
function frameShortcuts(
	host: Host,
	actions: ReturnType<typeof frameActions>,
	selectAll: MenuAction,
	isDisabled: (command: string) => boolean,
): Shortcut[] {
	const { files, print, slides, edits, text, cases, alignments, arranging } = actions;
	const { fontDialog, links, notes, thumbnails, placing, zoom, show } = actions;
	const keys = [
		...actionsIn(files(), edits().finding, text().font, text().lists, alignments()),
		// While text is edited this key is Subscript's, and Zoom In's otherwise.
		...(isEditingText() ? [{ ...text().font.subscript, shortcut: "Ctrl+=" }] : []),
		fontDialog(),
		...frameKeys(host, { arranging: arranging(), edits: edits(), zoom: zoom() }, isDisabled),
		...show().keys,
		cases().cycle,
		cases().clear,
		slides().add,
		links().insert,
		print(),
		selectAll,
		notes(),
		thumbnails(),
		placing().gridlines,
		placing().guides,
		...paneKeys(host, isDisabled),
	];
	return isShowing() ? keys.map(withoutUse) : keys;
}

/** The whole tool, from the menu bar down to the status bar. Every command it runs goes through `session`. */
export function Frame(props: { openware: Openware; session: HeadlessSession<SlidesSessionState> }) {
	const host = hostOf(props);
	const state = createMemo(() => props.session.state());
	const isDisabled = disabledTest(state);
	const actions = frameActions(host, state, isDisabled);
	const { files, slides, edits, text, alignments, arranging, paints } = actions;
	const { shapes, textBox, links, pictures, notes, zoom, show } = actions;
	// Which part of the workspace had the focus last, as opening a menu takes it away.
	const [inThumbnails, setInThumbnails] = createSignal(false);
	const selectAll = () => selectAllAction(host, inThumbnails(), isDisabled);
	const keys = () => frameShortcuts(host, actions, selectAll(), isDisabled);
	watchPhoneLayout();
	onMount(() => startWorkspace(host, (offer) => takeOfferedPictures(host, offer)));
	return (
		<main class="slides-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<div class="slides-frame__editor" inert={isShowing()}>
				<MenuBar
					menus={barMenus(
						host,
						actions,
						{ alignTo: state().alignTo, selectAll: selectAll() },
						isDisabled,
					)}
				/>
				<Toolbars
					host={host}
					fontBoxes={state().fontBoxes}
					quickAccess={{ save: files().save, history: edits().history }}
					slides={slides()}
					text={text()}
					alignments={alignments()}
					shapes={shapes()}
					textBox={textBox()}
					pictures={pictures()}
					paints={paints()}
					present={show().current}
					isDisabled={isDisabled}
				/>
				<ProblemAlert />
				<div class="slides-frame__body">
					<Workspace
						openware={props.openware}
						session={props.session}
						slides={thumbnailMenu(host, slides(), isDisabled)}
						outline={outlineViewActions(host, isDisabled)}
						section={(position) => sectionHeaderMenu(host, isDisabled, position)}
						lists={galleryMenus(host, isDisabled("paragraph.bullets"))}
						order={arranging().order}
						links={links().context}
						{...objectMenus(host, actions, isDisabled)}
						point={pointMenu(host)}
						guide={(index) => guideMenu(host, index)}
						slide={slideContextMenu(host, actions.placing(), isDisabled)}
						clipboard={edits().clipboard}
						paints={paints()}
						background={backgroundMenus(host)}
						isDisabled={isDisabled}
						onFocusIn={({ target }) =>
							setInThumbnails(target.closest("[role='listbox']:not(.task-pane *)") !== null)
						}
					/>
					<FindDialog session={props.session} isDisabled={isDisabled} onClosed={focusEdited} />
				</div>
				<Status
					session={props.session}
					notes={notes()}
					show={show().current}
					zoom={zoom()}
					isDisabled={isDisabled}
				/>
			</div>
			<RunningShow session={props.session} />
			<Dialogs host={host} />
			<Shortcuts actions={keys()} />
		</main>
	);
}
