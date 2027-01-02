import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Highlighter } from "lucide-solid";
import { createMemo, onCleanup, onMount, Show } from "solid-js";
import { changeActions } from "../features/accept-reject/index.ts";
import { alignMenu } from "../features/align/index.ts";
import { alignmentActions } from "../features/alignment/index.ts";
import { AltTextPane, altTextActions, isAltTextPaneOpen } from "../features/alt-text/index.ts";
import { orderActions } from "../features/arrange/index.ts";
import { bookmarkAction, isBookmarking } from "../features/bookmarks/index.ts";
import { boxActions } from "../features/borders-shading/index.ts";
import { breakActions } from "../features/breaks/index.ts";
import { bulletActions, definingBullet } from "../features/bullets/index.ts";
import { clipboardActions } from "../features/clipboard/index.ts";
import { columnsAction, isSettingColumns } from "../features/columns/index.ts";
import { CommentsPane, commentActions, shownPlace } from "../features/comments/index.ts";
import { contentsActions } from "../features/contents/index.ts";
import { coverPageActions } from "../features/cover-pages/index.ts";
import { cropActions, isPicturePaneOpen } from "../features/crop/index.ts";
import { customDictionaryActions, isEditingWords } from "../features/custom-dictionary/index.ts";
import { dropCapActions, isDropping } from "../features/drop-cap/index.ts";
import { createStyleAction } from "../features/edit-styles/index.ts";
import { exportAction, exporting } from "../features/export-pdf/index.ts";
import { fillMenu } from "../features/fill/index.ts";
import { findActions, findTab } from "../features/find/index.ts";
import { FontToolbar, fontActions } from "../features/font/index.ts";
import { fontDialogActions } from "../features/font-dialog/index.ts";
import { footnoteActions } from "../features/footnotes/index.ts";
import { PainterButton, painterActions } from "../features/format-painter/index.ts";
import { formattingMarksAction } from "../features/formatting-marks/index.ts";
import { browseActions } from "../features/go-to/index.ts";
import { groupActions } from "../features/group/index.ts";
import { headerOptionActions, isSettingHeaders } from "../features/header-options/index.ts";
import { headerActions, isInHeader } from "../features/headers/index.ts";
import { highlightActions } from "../features/highlight/index.ts";
import { indentActions } from "../features/indents/index.ts";
import { linkActions, linking } from "../features/links/index.ts";
import { listDialog, listValueActions } from "../features/list-values/index.ts";
import { pageSetupActions } from "../features/margins/index.ts";
import { navigationAction } from "../features/navigation-pane/index.ts";
import { definingNumber, numberingActions } from "../features/numbering/index.ts";
import { layoutActions } from "../features/object-size/index.ts";
import { isSettingOptions, optionsAction, overtypeKeys } from "../features/options/index.ts";
import { isOutlineShown, outlineActions } from "../features/outline/index.ts";
import { pageBordersAction } from "../features/page-borders/index.ts";
import { isNumberingPages, numberFormatActions } from "../features/page-number-formats/index.ts";
import { pageNumberActions } from "../features/page-numbers/index.ts";
import { isSettingPages, pageSetupItems } from "../features/page-setup/index.ts";
import { paragraphActions } from "../features/paragraph-dialog/index.ts";
import { adjustActions } from "../features/picture-adjust/index.ts";
import { isPictureSelected, pictureActions } from "../features/pictures/index.ts";
import { printAction, printing } from "../features/print/index.ts";
import { isShowingProperties, propertiesAction } from "../features/properties/index.ts";
import { removeBackgroundAction } from "../features/remove-background/index.ts";
import { rotateMenu } from "../features/rotate/index.ts";
import { isSettingGrid, rulerActions } from "../features/ruler-gridlines/index.ts";
import { openSaveAs, requestSave, savingAs } from "../features/save/index.ts";
import { SelectSeveralButton } from "../features/selection/index.ts";
import {
	isSelectionPaneOpen,
	SelectionPane,
	selectionPaneAction,
} from "../features/selection-pane/index.ts";
import { sendToMenu } from "../features/send-to/index.ts";
import { isShapeSelected, shapeMenu, shapesMenu } from "../features/shapes/index.ts";
import { isSorting, sortAction } from "../features/sort/index.ts";
import { spacingActions } from "../features/spacing/index.ts";
import { characterCodeKeys } from "../features/special-typing/index.ts";
import {
	isPaneOpen,
	SpellingButton,
	SpellingPane,
	spellingActions,
} from "../features/spelling/index.ts";
import { isSavingSet, styleSetActions } from "../features/style-sets/index.ts";
import { StylesToolbar, styleActions } from "../features/styles/index.ts";
import {
	isApplying,
	isSettingPane,
	isStylesPaneOpen,
	StylesPane,
	StylesPaneButton,
	stylesPaneActions,
} from "../features/styles-pane/index.ts";
import { symbolActions, symbolTab } from "../features/symbols/index.ts";
import { cellAlignmentActions } from "../features/table-alignment/index.ts";
import { tableBorderActions } from "../features/table-borders/index.ts";
import { tableDesignActions } from "../features/table-design/index.ts";
import { isSplitting, tableMergeActions } from "../features/table-merge/index.ts";
import { isSettingTable, tablePropertiesAction } from "../features/table-properties/index.ts";
import { changingCells, tableRowActions } from "../features/table-rows/index.ts";
import { tableSelectMenu } from "../features/table-select/index.ts";
import { isSizingCells, tableSizeActions } from "../features/table-size/index.ts";
import { insertingTable, isInTable, tableActions } from "../features/tables/index.ts";
import { isChoosingTemplate, templatesAction } from "../features/templates/index.ts";
import { isShapePaneOpen, textBoxActions } from "../features/text-boxes/index.ts";
import { textCaseActions } from "../features/text-case/index.ts";
import { textDirectionAction } from "../features/text-direction/index.ts";
import { createdScheme, themeSchemeActions } from "../features/theme-schemes/index.ts";
import { themesAction } from "../features/themes/index.ts";
import { ModeSelect, TrackingButton, trackingActions } from "../features/track-changes/index.ts";
import { UndoButtons, undoActions } from "../features/undo/index.ts";
import { isReading, ReadMode, ViewButtons, viewActions } from "../features/views/index.ts";
import { isWatermarking, watermarkAction } from "../features/watermark/index.ts";
import { WordCountButton, wordCountAction } from "../features/word-count/index.ts";
import {
	type Host,
	ProblemAlert,
	requestNew,
	requestOpen,
	StatusBar,
} from "../features/workspace/index.ts";
import { wrapActions } from "../features/wrap-text/index.ts";
import { ZoomControls, zoomActions, zooming } from "../features/zoom/index.ts";
import type { PressSessionState } from "../headless.ts";
import { askedQuestion } from "../model/asked-question.ts";
import { bordersTab } from "../model/borders-dialog.ts";
import { documentName, selection } from "../model/document.ts";
import { isFontOpen } from "../model/font-dialog.ts";
import { layoutTab } from "../model/layout-dialog.ts";
import type { MenuAction } from "../model/menu-action.ts";
import { paragraphTab } from "../model/paragraph-dialog.ts";
import { styleDialog } from "../model/style-dialogs.ts";
import { optionsDialog } from "../model/table-options-dialog.ts";
import { openTabs, tabsDialogAction } from "../model/tabs-dialog.ts";
import { setIsPhone } from "../model/touch.ts";
import { MenuButton } from "../shared/ui/menu-button.tsx";
import { t } from "../text.ts";
import { Dialogs } from "./dialogs.tsx";
import { DocumentArea } from "./document-area.tsx";
import { FormatPicturePane } from "./format-picture-pane.tsx";
import { FormatShapePane } from "./format-shape-pane.tsx";
import { InsertToolbar } from "./insert-toolbar.tsx";
import { ParagraphToolbar } from "./paragraph-toolbar.tsx";
import { Shortcuts } from "./shortcuts.tsx";
import { SplitButton } from "./split-button.tsx";
import { Workspace } from "./workspace.tsx";
import "./frame.css";

/** The File menu's actions. */
function fileActions(host: Host, state: PressSessionState) {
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
	const saving = { save, saveUnder, sendTo: sendToMenu(host) };
	return {
		start,
		startFrom: templatesAction(),
		open,
		...saving,
		print: printAction(),
		exportUnder: exportAction(),
		properties: propertiesAction(state),
		options: optionsAction(),
	};
}

/** The Numbering menu, with the items for the numbers and the indents of a list after its formats. */
function numberingMenu(
	session: HeadlessSession,
	state: PressSessionState,
	ofLists: readonly MenuAction[],
): MenuAction {
	const { menu } = numberingActions(session, state);
	return {
		label: menu.label,
		get submenu() {
			return [...menu.submenu, ...ofLists];
		},
	};
}

/** The Format menu's items, and all the actions that format text and paragraphs with a key. */
function formatActions(session: HeadlessSession, state: PressSessionState) {
	const font = fontActions(session, state);
	const dialog = fontDialogActions(session, state);
	const highlight = highlightActions(session, state);
	const alignment = alignmentActions(session, state);
	const spacing = spacingActions(session, state);
	const indents = indentActions(session, state);
	const paragraph = paragraphActions(session, state);
	const box = boxActions(session, state).menu;
	const marks = formattingMarksAction(session, state);
	const clear = { ...font.clear, label: t("font.clear-menu") };
	const painter = painterActions(session, state);
	const textCase = textCaseActions(session, state);
	const lists = listValueActions(session, state);
	const pane = stylesPaneActions(session, state);
	const styles = styleActions(session, state, {
		styleMenu: pane.styleMenu,
		more: [createStyleAction(state), ...pane.menu, clear],
	});
	const text = [
		...[font.bold, font.italic, font.underline, dialog.underlines],
		...[font.strikethrough, dialog.doubleStrikethrough, font.subscript, font.superscript],
		...[...dialog.effects, font.increase, font.decrease],
		...[font.chooseColour, highlight.menu, font.reset],
	];
	const alignments = Object.values(alignment).map((action) => ({ ...action, isChoice: true }));
	const menu: MenuAction[] = [
		dialog.open,
		paragraph.open,
		{ label: t("font.text"), submenu: text },
		textCase.menu,
		{ label: t("align.menu"), submenu: alignments },
		{ label: t("spacing.menu"), submenu: spacing },
		{ label: t("indents.menu"), submenu: Object.values(indents) },
		tabsDialogAction(state),
		bulletActions(session, state).menu,
		numberingMenu(session, state, lists.menu),
		box,
		styles.menu,
		textDirectionAction(session, state),
		sortAction(state),
		...painter.menu,
		clear,
		paragraph.reset,
		marks,
	];
	const keys = [
		styles.keys,
		pane.keys,
		font,
		dialog.keys,
		highlight.keys,
		textCase.keys,
		alignment,
		spacing,
		indents,
		paragraph,
		painter.keys,
		{ marks },
	];
	const context = [dialog.open, paragraph.open, ...lists.context];
	const underlines = dialog.underlines;
	return { menu, highlight, underlines, keys, context, box, stylesPane: pane.button };
}

/** The items of the Table menu, of Insert for tables, and of what a right-click in a table offers. */
function tableMenus(session: HeadlessSession, state: PressSessionState) {
	const rows = tableRowActions(session, state);
	const merging = tableMergeActions(session, state);
	const sizing = tableSizeActions(session, state);
	const { insert, menu } = tableActions(session, state);
	const changing = [rows, merging, sizing, cellAlignmentActions(session, state)];
	const design = tableDesignActions(session, state);
	const borders = tableBorderActions(session, state);
	const properties = tablePropertiesAction(state);
	const onCells = [
		...[...rows.context(), ...merging.context, ...sizing.context],
		...[...borders.context, properties],
	];
	return {
		insert,
		menu: [
			...[tableSelectMenu(session), ...design.menu, ...borders.menu],
			...[...changing.flatMap((each) => each.menu), ...menu, properties],
		],
		context: isInTable() ? onCells : [],
		/** Those of a table come before those that the same keys run elsewhere. */
		keys: { ...(isInTable() ? merging.keys : {}), ...borders.keys },
	};
}

/** The actions for pictures, with the item that opens the Format Picture pane. */
function pictureMenus(host: Host, session: HeadlessSession, state: PressSessionState) {
	const { crop, format } = cropActions(session, state);
	const { menu, context, ...inserting } = pictureActions(host, state);
	const adjusting = adjustActions(session, state);
	const removeBackground = removeBackgroundAction(session, state);
	return {
		...inserting,
		keys: adjusting.keys,
		menu: (size: MenuAction) =>
			menu({ removeBackground, adjusting: adjusting.menu, crop, size, format }),
		context: (others: Omit<Parameters<typeof context>[0], "format">) =>
			context({ ...others, format }),
	};
}

/** The actions for text boxes, with those of the Shape menu that fill them and other shapes. */
function textBoxMenus(session: HeadlessSession, state: PressSessionState) {
	return { ...textBoxActions(session, state), fill: fillMenu(session, state) };
}

/** The actions for headers and footers, and for the page numbers that go into them and the text, `pictures` being the item that inserts those. */
function headerMenus(session: HeadlessSession, state: PressSessionState, pictures: MenuAction) {
	const headers = headerActions(session, state);
	const formats = numberFormatActions(state);
	const numbers = pageNumberActions(session, state, formats.open);
	const more = headerOptionActions(session, state, pictures);
	const insert = [...headers.insert, numbers.menu];
	return {
		...headers,
		context: formats.context,
		insert,
		menu: [...insert, ...more.insert, ...headers.moves, ...more.options, headers.keys.close],
		keys: { ...headers.keys, ...numbers.keys },
	};
}

/** The actions that check the spelling, with those for the user's dictionary and the errors hidden or ignored. */
function spellingMenus(session: HeadlessSession, state: PressSessionState) {
	const spelling = spellingActions(session, state);
	const { menu, hide } = customDictionaryActions(session, state);
	return {
		...spelling,
		menu: { ...spelling.menu, submenu: [...spelling.menu.submenu, ...menu] },
		buttonMenu: [hide],
	};
}

/** The items of Layout that set pages up, and those of Design for the theme, the styles and for what is drawn behind and round them. */
function pageActions(session: HeadlessSession, state: PressSessionState) {
	const dialog = pageSetupItems(state);
	const setup = pageSetupActions(session, state, dialog);
	return {
		setup: [...setup, columnsAction(session, state), dialog.open],
		design: [
			themesAction(session, state),
			...themeSchemeActions(session, state),
			...styleSetActions(session, state),
			watermarkAction(session, state),
			pageBordersAction(state),
		],
	};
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
	const writing = [savingAs(), printing(), exporting(), isChoosingTemplate()];
	const linkingTo = [linking() !== null, isBookmarking()];
	const defining = [definingBullet(), definingNumber()];
	const changingTables = [
		insertingTable(),
		changingCells() !== null,
		isSplitting(),
		isSizingCells(),
		optionsDialog() !== null,
		isSettingTable(),
	];
	const sizing = [zooming(), layoutTab() !== null];
	const formatting = [isFontOpen(), paragraphTab() !== null, openTabs() !== null];
	const listing = [listDialog() !== null, isSorting(), isSettingPane(), isEditingWords()];
	const drawing = [
		isSettingGrid(),
		bordersTab() !== null,
		isDropping(),
		isWatermarking(),
		askedQuestion() !== null,
	];
	const settingPages = [
		isSettingColumns(),
		isSettingHeaders(),
		isNumberingPages(),
		isSettingPages(),
	];
	const styling = [styleDialog() !== null, createdScheme() !== null, isSavingSet()];
	const beside = [findTab() !== null, symbolTab() !== null, isApplying()];
	const ofFile = [isSettingOptions(), isShowingProperties()];
	const open = [
		...[writing, linkingTo, defining, changingTables, sizing, formatting],
		...[listing, drawing, settingPages, styling, beside, ofFile],
	];
	return open.flat().includes(true);
}

/** The actions that change how the document is looked at. */
function viewingActions(session: HeadlessSession, state: () => PressSessionState) {
	const views = createMemo(() => viewActions(session, state()));
	const zoom = createMemo(() => zoomActions(session, state()));
	const outline = createMemo(() => outlineActions(session, state()));
	const rulers = createMemo(() => rulerActions(session, state()));
	return { views, zoom, outline, rulers, navigation: () => navigationAction(session) };
}

/** The actions that break pages and lines, and those that add whole pages. */
function breakMenus(session: HeadlessSession, state: PressSessionState) {
	return { ...breakActions(session, state), pages: coverPageActions(session, state) };
}

/** The actions that show the panes for objects: the one that describes the selected object and the one that lists those of the page. */
function objectPaneActions(session: HeadlessSession, state: PressSessionState) {
	return {
		altText: altTextActions(session, state),
		list: selectionPaneAction(session, state),
	};
}

/** The actions of every feature, as the session's state has them now. */
function frameActions(host: Host, session: HeadlessSession, state: () => PressSessionState) {
	const file = createMemo(() => fileActions(host, state()));
	const undoing = createMemo(() => undoActions(session, state()));
	const clipboard = createMemo(() => clipboardActions(session, state()));
	const finding = createMemo(() => findActions(session, state()));
	const browsing = browseActions(session);
	const selectAll = selectAllAction(session);
	const format = createMemo(() => formatActions(session, state()));
	const breaks = createMemo(() => breakMenus(session, state()));
	const pageSetup = createMemo(() => pageActions(session, state()));
	const tables = createMemo(() => tableMenus(session, state()));
	const pictures = createMemo(() => pictureMenus(host, session, state()));
	const shapes = createMemo(() => shapesMenu(session, state()));
	const textBoxes = createMemo(() => textBoxMenus(session, state()));
	const layout = createMemo(() => layoutActions(state()));
	const rotate = createMemo(() => rotateMenu(session, state(), layout().rotation));
	const wrap = createMemo(() => wrapActions(session, state()));
	const order = createMemo(() => orderActions(session, state()));
	const viewing = viewingActions(session, state);
	const align = createMemo(() => alignMenu(session, state(), [viewing.rulers().settings]));
	const group = createMemo(() => groupActions(session, state()));
	const objectPanes = createMemo(() => objectPaneActions(session, state()));
	const links = createMemo(() => linkActions(session, state()));
	const bookmark = createMemo(() => bookmarkAction());
	const dropCap = createMemo(() => dropCapActions(session, state()));
	const symbols = createMemo(() => symbolActions(session, state()));
	const contents = createMemo(() => contentsActions(session, state()));
	const footnotes = createMemo(() => footnoteActions(session, state()));
	const headers = createMemo(() => headerMenus(session, state(), pictures().insert));
	const wordCount = createMemo(() => wordCountAction(session, state()));
	const spelling = createMemo(() => spellingMenus(session, state()));
	const tracking = createMemo(() => trackingActions(session, state()));
	const changes = createMemo(() => changeActions(session, state()));
	const comments = createMemo(() => commentActions(session, state()));
	return {
		...{
			file,
			undoing,
			clipboard,
			finding,
			browsing,
			selectAll,
			format,
			breaks,
			pageSetup,
			tables,
			pictures,
			shapes,
			textBoxes,
			layout,
			rotate,
			wrap,
			order,
			align,
			group,
			objectPanes,
			links,
			bookmark,
		},
		...{ contents, footnotes, headers, wordCount, spelling, tracking, changes },
		...{ comments, symbols, dropCap, ...viewing, overtype: () => overtypeKeys(session) },
		characterCode: () => characterCodeKeys(session, state()),
	};
}

type FrameActions = ReturnType<typeof frameActions>;

/** The actions that keys run: in Read Mode, which has no menus, those of the file and the views alone. */
function keyActions(actions: FrameActions): MenuAction[] {
	const { file, selectAll, views, zoom } = actions;
	const showing = [...Object.values(views()), ...Object.values(zoom().keys)];
	const always = [...Object.values(file()), selectAll, ...showing];
	if (isReading()) return always;
	const others = [
		actions.undoing().run,
		actions.pictures().keys,
		actions.clipboard().keys,
		actions.overtype(),
		actions.finding().keys,
		actions.browsing,
		...actions.format().keys,
		actions.tables().keys,
		actions.breaks().keys,
		actions.links().keys,
		{ bookmark: actions.bookmark() },
		actions.symbols().keys,
		actions.characterCode(),
		actions.contents().keys,
		actions.footnotes().keys,
		actions.headers().keys,
		{ wordCount: actions.wordCount() },
		actions.spelling().keys,
		{ track: actions.tracking().button },
		actions.comments().keys,
		actions.outline().keys,
	];
	return [...always, ...others.flatMap((each) => Object.values<MenuAction>(each))];
}

/** What a right-click on the pages offers after Paste. */
function contextActions(actions: FrameActions): MenuAction[] {
	const { links, comments, changes, tracking, footnotes, tables, pictures } = actions;
	const [order, wrap, altText, size] = [
		[...actions.group().context(), ...actions.order().context()],
		actions.wrap().context(),
		actions.objectPanes().altText.context(),
		actions.layout().context(),
	];
	const reviewing = [...comments().context(), ...changes().context(tracking().button)];
	if (isPictureSelected()) {
		const link = [links().insert, ...links().context()];
		const own = pictures().context({ order, link, wrap, altText, size });
		return [...own, ...reviewing, comments().start];
	}
	const dropCap = actions.dropCap().context();
	if (dropCap.length > 0) {
		return [...links().context(), actions.format().box, ...dropCap, ...reviewing];
	}
	const text = selection().kind === "objects" ? [] : actions.format().context;
	return [
		...actions.headers().context(),
		...text,
		...actions.outline().context(),
		...actions.textBoxes().context(),
		...[...links().context(), ...reviewing, ...footnotes().context(), ...tables().context],
		...[...order, ...wrap, ...altText, ...size, comments().start],
	];
}

/** What the document's pages are given to work with, read anew wherever they use it. */
function pageProps(session: HeadlessSession, actions: FrameActions) {
	const { headers, spelling, contents, wrap } = actions;
	return {
		session,
		get onHeader() {
			return headers().onPage();
		},
		get proofing() {
			return spelling().context();
		},
		get clipboard() {
			return actions.clipboard().context;
		},
		get menu() {
			return contextActions(actions);
		},
		get contents() {
			return contents();
		},
		get wrapping() {
			return wrap().beside;
		},
	};
}

/** Closes the menu bar that a phone has open on Escape, with every menu that is open in it. */
function closeMenus(event: KeyboardEvent & { currentTarget: HTMLElement }): void {
	const { currentTarget: menus, key } = event;
	if (key !== "Escape" || !menus.matches(":popover-open")) return;
	event.preventDefault();
	event.stopPropagation();
	menus.hidePopover();
}

/** The menus, and the open file's name after them. */
function MenuBar(props: { actions: FrameActions }) {
	const { file, undoing, clipboard, finding, selectAll, format, breaks, pageSetup } = props.actions;
	const { tables, pictures, shapes, layout, rotate, wrap, order, align, links } = props.actions;
	const { group, objectPanes, textBoxes, bookmark, dropCap, symbols } = props.actions;
	const { contents, footnotes } = props.actions;
	const { headers, wordCount, spelling, tracking, changes, comments, views, zoom } = props.actions;
	const { navigation, outline, rulers } = props.actions;
	const select: MenuAction = { label: t("edit.select"), submenu: [selectAll] };
	return (
		<nav
			id="menus"
			class="press-frame__menus menu-bar"
			popover
			aria-label={t("menu.bar")}
			on:keydown={{ handleEvent: closeMenus, capture: true }}
		>
			<Show when={isOutlineShown()}>
				<MenuButton label={t("outline.menu")} actions={outline().menu} />
			</Show>
			<MenuButton label={t("menu.file")} actions={Object.values(file())} />
			<MenuButton
				label={t("menu.edit")}
				actions={[...undoing().menu, ...clipboard().menu, ...finding().menu, select]}
			/>
			<MenuButton
				label={t("menu.insert")}
				actions={[
					...[...breaks().pages, breaks().insert, tables().insert, pictures().insert, shapes()],
					...[textBoxes().insert, dropCap().menu, links().insert, bookmark()],
					...[comments().insert, ...headers().insert, symbols().menu],
				]}
			/>
			<MenuButton label={t("menu.format")} actions={format().menu} />
			<MenuButton
				label={t("menu.arrange")}
				actions={[
					...[wrap().menu, ...order().menu, objectPanes().list, align(), group().menu, rotate()],
					objectPanes().altText.menu,
				]}
			/>
			<MenuButton label={t("menu.design")} actions={pageSetup().design} />
			<MenuButton label={t("menu.layout")} actions={[breaks().menu, ...pageSetup().setup]} />
			<MenuButton label={t("menu.references")} actions={[contents().menu, footnotes().menu]} />
			<MenuButton
				label={t("menu.review")}
				actions={[
					...[spelling().menu, wordCount(), comments().menu],
					...[tracking().menu, changes().menu],
				]}
			/>
			<MenuButton
				label={t("menu.view")}
				actions={[
					...[...Object.values(views()), rulers().ruler, rulers().gridlines],
					...[navigation(), zoom().menu],
				]}
			/>
			<Show when={isInHeader()}>
				<MenuButton label={t("headers.menu")} actions={headers().menu} />
			</Show>
			<Show when={isInTable()}>
				<MenuButton label={t("tables.menu")} actions={tables().menu} />
			</Show>
			<Show when={isPictureSelected()}>
				<MenuButton label={t("pictures.name")} actions={pictures().menu(layout().menu)} />
			</Show>
			<Show when={isShapeSelected()}>
				<MenuButton
					label={t("shapes.format-menu")}
					actions={shapeMenu({ ...textBoxes(), size: layout().menu })}
				/>
			</Show>
			<p class="press-frame__document">{documentName()}</p>
		</nav>
	);
}

/** The toolbars, then the Mode box and Save at their end. */
function Toolbars(props: { host: Host; state: PressSessionState; actions: FrameActions }) {
	const session = props.host.session;
	const { format, tables, pictures, links, comments } = props.actions;
	return (
		<div class="press-frame__toolbars toolbar">
			<button type="button" class="menu-bar__open quiet" popovertarget="menus">
				{t("menu.open")}
			</button>
			<div role="toolbar" aria-label={t("toolbar.quick-access")} class="press-frame__quick-access">
				<UndoButtons session={session} state={props.state} />
				<PainterButton session={session} state={props.state} />
				<SelectSeveralButton />
			</div>
			<hr class="toolbar__divider" aria-orientation="vertical" />
			<StylesToolbar session={session} state={props.state}>
				<StylesPaneButton action={format().stylesPane} />
			</StylesToolbar>
			<hr class="toolbar__divider" aria-orientation="vertical" />
			<FontToolbar session={session} state={props.state} underlines={format().underlines}>
				<SplitButton
					actions={format().highlight}
					icon={Highlighter}
					arrow={t("highlight.choose")}
				/>
			</FontToolbar>
			<hr class="toolbar__divider" aria-orientation="vertical" />
			<ParagraphToolbar session={session} state={props.state} />
			<hr class="toolbar__divider" aria-orientation="vertical" />
			<InsertToolbar
				table={tables().insert}
				picture={pictures().button}
				link={links().insert}
				comment={comments().start}
			/>
			<div class="press-frame__end">
				<ModeSelect session={session} state={props.state} />
				<button
					type="button"
					class="primary press-frame__save"
					title={t("button.tip", { label: t("file.save"), shortcut: "Ctrl+S" })}
					onClick={() => void requestSave(props.host)}
				>
					{t("file.save")}
				</button>
			</div>
		</div>
	);
}

/** The windows that Openware's stylesheet lays out as a phone. */
const PHONE = "(max-width: 719.98px), (max-height: 479.98px)";

/** Keeps up to date whether the window is a phone's. Returns what stops it. */
function followPhone(): () => void {
	const phone = window.matchMedia(PHONE);
	const follow = () => setIsPhone(phone.matches);
	follow();
	phone.addEventListener("change", follow);
	return () => phone.removeEventListener("change", follow);
}

/** The whole tool, from the menu bar down to the status bar. Every command it runs goes through `session`. */
export function Frame(props: { openware: Openware; session: HeadlessSession<PressSessionState> }) {
	const { openware, session } = props;
	const host: Host = { openware, session };
	const state = createMemo(() => session.state());
	const actions = frameActions(host, session, state);
	const pages = pageProps(session, actions);
	const { spelling, wordCount, tracking, views, zoom } = actions;
	onMount(() => onCleanup(followPhone()));
	onMount(() => onCleanup(openware.files.onOffered(() => void requestOpen(host))));
	return (
		<main class="press-frame">
			<h1 class="visually-hidden">{t("tool.name")}</h1>
			<Show when={!isReading()}>
				<MenuBar actions={actions} />
				<Toolbars host={host} state={state()} actions={actions} />
			</Show>
			<Show when={!isAsking()}>
				<ProblemAlert />
			</Show>
			<Show
				when={isReading()}
				fallback={
					<div class="press-frame__middle">
						<DocumentArea {...pages} state={state()} />
						<Show when={isPaneOpen()}>
							<SpellingPane session={session} state={state()} check={spelling().keys.checkAll} />
						</Show>
						<Show when={shownPlace() === "list"}>
							<CommentsPane session={session} />
						</Show>
						<Show when={isStylesPaneOpen()}>
							<StylesPane session={session} styleBox={state().styleBox} />
						</Show>
						<Show when={isShapePaneOpen()}>
							<FormatShapePane session={session} state={state()} />
						</Show>
						<Show when={isPicturePaneOpen()}>
							<FormatPicturePane session={session} state={state()} />
						</Show>
						<Show when={isAltTextPaneOpen()}>
							<AltTextPane session={session} state={state()} />
						</Show>
						<Show when={isSelectionPaneOpen()}>
							<SelectionPane session={session} state={state()} />
						</Show>
					</div>
				}
			>
				<ReadMode session={session}>
					<Workspace {...pages} />
				</ReadMode>
			</Show>
			<StatusBar status={state().status}>
				<WordCountButton text={state().wordCount} action={wordCount()} />
				<SpellingButton
					action={spelling().button}
					menu={spelling().buttonMenu}
					hasErrors={state().misspellings.length > 0}
				/>
				<TrackingButton action={tracking().button} />
				<ViewButtons actions={views()} />
				<ZoomControls session={session} actions={zoom()} />
			</StatusBar>
			<Dialogs host={host} />
			<Shortcuts actions={keyActions(actions)} />
		</main>
	);
}
