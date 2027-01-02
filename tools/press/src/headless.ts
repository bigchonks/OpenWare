import type {
	HeadlessFile,
	HeadlessPlatform,
	HeadlessSession,
	PressOther,
} from "@openware/tool-sdk/headless";
import { commands as settling } from "./features/accept-reject/state.ts";
import {
	commands as findingMore,
	readingHighlight,
	startAdvancedFind,
} from "./features/advanced-find/state.ts";
import { commands as aligningObjects, startAlign } from "./features/align/state.ts";
import { commands as aligning } from "./features/alignment/state.ts";
import { commands as describingObjects, startAltText } from "./features/alt-text/state.ts";
import { commands as ordering } from "./features/arrange/state.ts";
import { commands as markingPlaces } from "./features/bookmarks/state.ts";
import { commands as boxingIn, startBoxChoices } from "./features/borders-shading/state.ts";
import { commands as breaking } from "./features/breaks/state.ts";
import { commands as bulleting, startBulletChoices } from "./features/bullets/state.ts";
import { commands as clickingToType } from "./features/click-and-type/state.ts";
import { commands as clipping, startClipboard } from "./features/clipboard/state.ts";
import { commands as settingColumns } from "./features/columns/state.ts";
import { commands as commenting, startComments } from "./features/comments/state.ts";
import { commands as listingContents } from "./features/contents/state.ts";
import { commands as coveringPages } from "./features/cover-pages/state.ts";
import { commands as cropping, startCrop } from "./features/crop/state.ts";
import { commands as keepingWords } from "./features/custom-dictionary/state.ts";
import { commands as dropping } from "./features/drop-cap/state.ts";
import { commands as editingStyles } from "./features/edit-styles/state.ts";
import { exportPdf, exportSettings } from "./features/export-pdf/state.ts";
import { commands as filling } from "./features/fill/state.ts";
import { commands as finding, searchState, startSearch } from "./features/find/state.ts";
import { commands as formatting, startFontChoices } from "./features/font/state.ts";
import { commands as formattingFont } from "./features/font-dialog/state.ts";
import { commands as addingNotes } from "./features/footnotes/state.ts";
import { paintAfter, commands as painting, startPainter } from "./features/format-painter/state.ts";
import { commands as marking } from "./features/formatting-marks/state.ts";
import { commands as goingTo } from "./features/go-to/state.ts";
import { commands as grouping, startGroups } from "./features/group/state.ts";
import { commands as optingHeaders } from "./features/header-options/state.ts";
import { commands as editingHeaders, isInHeader } from "./features/headers/state.ts";
import {
	highlightAfter,
	commands as highlighting,
	startHighlighter,
} from "./features/highlight/state.ts";
import { commands as indenting } from "./features/indents/state.ts";
import { commands as linking } from "./features/links/state.ts";
import { commands as valuingLists } from "./features/list-values/state.ts";
import { commands as pageSetup } from "./features/margins/state.ts";
import { commands as moving } from "./features/move-resize/state.ts";
import {
	commands as navigating,
	navigationState,
	startNavigation,
} from "./features/navigation-pane/state.ts";
import { commands as numbering, startNumberChoices } from "./features/numbering/state.ts";
import { commands as sizing } from "./features/object-size/state.ts";
import { commands as optioning, shownOptions } from "./features/options/state.ts";
import { meetOthers, othersState, showOwnPlace } from "./features/others/state.ts";
import { isOutlineShown, commands as outlining, startOutline } from "./features/outline/state.ts";
import { commands as borderingPages } from "./features/page-borders/state.ts";
import { commands as formattingNumbers } from "./features/page-number-formats/state.ts";
import { commands as numberingPages } from "./features/page-numbers/state.ts";
import { commands as settingUpPages } from "./features/page-setup/state.ts";
import { commands as settingParagraphs } from "./features/paragraph-dialog/state.ts";
import { commands as adjusting, startPictureAdjust } from "./features/picture-adjust/state.ts";
import { isPictureSelected, commands as picturing } from "./features/pictures/state.ts";
import { commands as printing } from "./features/print/state.ts";
import { commands as describing } from "./features/properties/state.ts";
import {
	commands as removingBackgrounds,
	startRemoveBackground,
} from "./features/remove-background/state.ts";
import { commands as turning } from "./features/rotate/state.ts";
import { commands as measuring } from "./features/ruler-gridlines/state.ts";
import { saveDocument, saveSettings } from "./features/save/state.ts";
import { commands as selecting } from "./features/selection/state.ts";
import {
	commands as listingObjects,
	selectionPaneState,
	startSelectionPane,
} from "./features/selection-pane/state.ts";
import { commands as sending } from "./features/send-to/state.ts";
import { followSession, keepSession, restoreSession } from "./features/session/state.ts";
import { isShapeSelected, commands as shaping } from "./features/shapes/state.ts";
import { commands as sorting } from "./features/sort/state.ts";
import { commands as spacing } from "./features/spacing/state.ts";
import { commands as specialTyping } from "./features/special-typing/state.ts";
import {
	commands as checkingSpelling,
	misspellings,
	startSpelling,
} from "./features/spelling/state.ts";
import { commands as settingStyles } from "./features/style-sets/state.ts";
import { styleBox, commands as styling } from "./features/styles/state.ts";
import {
	startStylesPane,
	stylesPane,
	commands as stylingPane,
} from "./features/styles-pane/state.ts";
import { recentSymbols, startSymbols, commands as symbols } from "./features/symbols/state.ts";
import { commands as aligningCells } from "./features/table-alignment/state.ts";
import { commands as borderingCells } from "./features/table-borders/state.ts";
import { commands as designingTables } from "./features/table-design/state.ts";
import { commands as draggingTables } from "./features/table-handles/state.ts";
import { commands as mergingCells } from "./features/table-merge/state.ts";
import { commands as settingTables } from "./features/table-properties/state.ts";
import { commands as changingTables } from "./features/table-rows/state.ts";
import { commands as selectingCells } from "./features/table-select/state.ts";
import { commands as sizingTables } from "./features/table-size/state.ts";
import { isInTable, startTableChoices, commands as tables } from "./features/tables/state.ts";
import { commands as tabbing } from "./features/tabs/state.ts";
import { commands as startingFrom } from "./features/templates/state.ts";
import { commands as text } from "./features/text/state.ts";
import { commands as boxing } from "./features/text-boxes/state.ts";
import { commands as changingCase } from "./features/text-case/state.ts";
import { commands as directing } from "./features/text-direction/state.ts";
import { isTextFile, openTextFile } from "./features/text-files/state.ts";
import { commands as choosingSchemes } from "./features/theme-schemes/state.ts";
import { commands as theming } from "./features/themes/state.ts";
import { takeInDocument } from "./features/together/state.ts";
import { startTracking, commands as tracking } from "./features/track-changes/state.ts";
import { commands as undoing } from "./features/undo/state.ts";
import { readingState, startViews, view, commands as viewing } from "./features/views/state.ts";
import { commands as watermarking } from "./features/watermark/state.ts";
import {
	startWordCount,
	commands as wordCounting,
	wordCountText,
} from "./features/word-count/state.ts";
import { openFile, startSession, commands as workspace } from "./features/workspace/state.ts";
import { commands as wrapping } from "./features/wrap-text/state.ts";
import { commands as zooming } from "./features/zoom/state.ts";
import { optionalSettings } from "./model/arguments.ts";
import { startBrowsing } from "./model/browsing.ts";
import { resetShapes } from "./model/chosen-shape.ts";
import { type Arguments, Cancelled, type Command, Question } from "./model/command.ts";
import { endCropElsewhere } from "./model/crop-mode.ts";
import { loadCustomDictionary } from "./model/custom-dictionary.ts";
import { loadCustomSchemes } from "./model/custom-schemes.ts";
import { loadCustomStyleSets } from "./model/custom-style-sets.ts";
import { loadWantedDictionaries } from "./model/dictionaries.ts";
import { problem, setProblem } from "./model/document.ts";
import { gridlinesShown } from "./model/drawing-grid.ts";
import { isBodyShown } from "./model/edited-header.ts";
import { followPages } from "./model/follow-pages.ts";
import { followText } from "./model/follow-text.ts";
import { loadWantedFonts } from "./model/fonts.ts";
import { highlighter } from "./model/highlighter.ts";
import { loadOptions } from "./model/kept-options.ts";
import { loadNewDocumentDefaults } from "./model/new-document-defaults.ts";
import { type PainterMode, painter } from "./model/painter.ts";
import { documentText } from "./model/reading.ts";
import { forgetColours } from "./model/recent-colours.ts";
import { endRemovingElsewhere } from "./model/removing-background.ts";
import { revealSelection } from "./model/reveal-selection.ts";
import { rulers, setRulers } from "./model/rulers.ts";
import { shownZoom } from "./model/shown-zoom.ts";
import { sidePaneName } from "./model/side-pane.ts";
import { currentLayout, documentState } from "./model/state.ts";
import { closeStyleDialog } from "./model/style-dialogs.ts";
import { startTableTools, tableToolsState } from "./model/table-pen.ts";
import { t } from "./text.ts";

/** Press's state as this build answers it. */
export type PressSessionState = ReturnType<typeof documentState> & {
	/** What the status bar's Status reads. */
	readonly status: string;
	/** The other people who work on the document now, and what they have selected. */
	readonly others: readonly PressOther[];
	/** What the status bar's word count reads. */
	readonly wordCount: string;
	/** What the Style box reads, empty while the selection holds several styles. */
	readonly styleBox: string;
	readonly view: ReturnType<typeof view>;
	/** Whether the rulers are switched on, also in Outline view, which hides them. */
	readonly rulers: boolean;
	/** Whether the drawing grid shows. */
	readonly gridlines: boolean;
	/** The zoom of the view that is shown. */
	readonly zoom: ReturnType<typeof shownZoom>;
	/** Read Mode's screen and settings, or null outside it. */
	readonly reading: ReturnType<typeof readingState>;
	/** Whether the body text shows, which it always does but while a header or footer is edited without it. */
	readonly documentTextShown: boolean;
	readonly disabled: readonly string[];
	/** The names of the toggle buttons that read as pressed. */
	readonly pressed: readonly string[];
	readonly problem: string | null;
	readonly menus: readonly string[];
	readonly navigation: ReturnType<typeof navigationState>;
	readonly search: ReturnType<typeof searchState>;
	/** The matches that Reading Highlight marks. */
	readonly readingHighlight: ReturnType<typeof readingHighlight>;
	readonly misspellings: ReturnType<typeof misspellings>;
	readonly painter: PainterMode;
	/** The pen and the switches of the Table menu. */
	readonly tableTools: ReturnType<typeof tableToolsState>;
	/** The options as they are in use, those of the Options dialog. */
	readonly options: ReturnType<typeof shownOptions>;
	/** The colour of the highlighter pen while it is on, or null. */
	readonly highlighter: string | null;
	/** The symbols used last, the newest first. */
	readonly recentSymbols: readonly string[];
	/** The name of the task pane that is open, or null. */
	readonly taskPane: string | null;
	/** What the Selection pane lists, empty while it is not shown. */
	readonly selectionPane: ReturnType<typeof selectionPaneState>;
	/** What the Styles pane lists while it is open, or null. */
	readonly stylesPane: readonly string[] | null;
};

/** Every command this build implements, by id: each feature's state.ts exports its own. */
const COMMANDS = new Map<string, Command>(
	Object.entries({
		...workspace,
		...startingFrom,
		...printing,
		...sending,
		...describing,
		...selecting,
		...text,
		...symbols,
		...specialTyping,
		...clickingToType,
		...clipping,
		...formatting,
		...formattingFont,
		...highlighting,
		...changingCase,
		...painting,
		...aligning,
		...directing,
		...spacing,
		...indenting,
		...settingParagraphs,
		...tabbing,
		...boxingIn,
		...sorting,
		...dropping,
		...styling,
		...stylingPane,
		...editingStyles,
		...bulleting,
		...numbering,
		...valuingLists,
		...marking,
		...breaking,
		...coveringPages,
		...editingHeaders,
		...optingHeaders,
		...numberingPages,
		...formattingNumbers,
		...pageSetup,
		...settingUpPages,
		...settingColumns,
		...theming,
		...choosingSchemes,
		...settingStyles,
		...borderingPages,
		...watermarking,
		...tables,
		...picturing,
		...cropping,
		...adjusting,
		...removingBackgrounds,
		...shaping,
		...boxing,
		...filling,
		...sizing,
		...moving,
		...turning,
		...wrapping,
		...ordering,
		...aligningObjects,
		...grouping,
		...describingObjects,
		...listingObjects,
		...selectingCells,
		...changingTables,
		...mergingCells,
		...sizingTables,
		...draggingTables,
		...aligningCells,
		...designingTables,
		...borderingCells,
		...settingTables,
		...linking,
		...markingPlaces,
		...listingContents,
		...addingNotes,
		...undoing,
		...finding,
		...findingMore,
		...goingTo,
		...tracking,
		...settling,
		...commenting,
		...wordCounting,
		...checkingSpelling,
		...keepingWords,
		...viewing,
		...measuring,
		...navigating,
		...outlining,
		...zooming,
		...optioning,
		"dialog.settings": { run: dialogSettings },
	}),
);

/** How often a layout is made again, for the fonts it asks for, the page numbers in its text or the shapes that follow theirs. */
const MOST_LAYOUTS = 6;

/** Whether options ask for a PDF, which is exported and not saved as the document. */
function asksForPdf({ format }: Arguments): boolean {
	return format === "pdf";
}

/** The values that Save As shows, or Export to PDF for that format. */
function savingSettings(options: Arguments): Arguments {
	return asksForPdf(options) ? { ...exportSettings(options) } : saveSettings(options);
}

/** The values that the dialog of the command `args` names shows, with the settings given typed into it. */
function dialogSettings(args: Arguments): Arguments {
	const { command } = args;
	if (typeof command !== "string") throw new Error(t("problem.text", { name: "command" }));
	const dialog = command === "save" ? savingSettings : COMMANDS.get(command)?.dialog;
	if (dialog === undefined) throw new Error(t("problem.no-dialog", { command }));
	return dialog(optionalSettings(args, "settings") ?? {});
}

/** The ids of the commands whose controls are disabled now. */
function disabledCommands(): string[] {
	return [...COMMANDS].flatMap(([id, command]) => (command.disabled?.() ? [id] : []));
}

/** The names of the toggle buttons that read as pressed now. */
function pressedButtons(): string[] {
	return [...COMMANDS.values()].flatMap((command) => command.pressed?.() ?? []);
}

/** What the status bar's Status reads. */
export function statusText(state: Pick<PressSessionState, "selection" | "pages">): string {
	return t("status.page", { page: state.selection.page, count: state.pages.length });
}

function state(): PressSessionState {
	const document = documentState();
	return {
		...document,
		status: statusText(document),
		others: othersState(),
		wordCount: wordCountText(),
		styleBox: styleBox(),
		view: view(),
		rulers: rulers(),
		gridlines: gridlinesShown(),
		zoom: shownZoom(),
		reading: readingState(),
		documentTextShown: isBodyShown(),
		disabled: disabledCommands(),
		pressed: pressedButtons(),
		problem: problem(),
		menus: [
			...(isOutlineShown() ? [t("outline.menu")] : []),
			...[t("menu.file"), t("menu.edit"), t("menu.insert")],
			...[t("menu.format"), t("menu.arrange"), t("menu.design"), t("menu.layout")],
			...[t("menu.references"), t("menu.review"), t("menu.view")],
			...(isInHeader() ? [t("headers.menu")] : []),
			...(isInTable() ? [t("tables.menu")] : []),
			...(isPictureSelected() ? [t("pictures.name")] : []),
			...(isShapeSelected() ? [t("shapes.format-menu")] : []),
		],
		navigation: navigationState(),
		search: searchState(),
		readingHighlight: readingHighlight(),
		misspellings: misspellings(),
		painter: painter(),
		tableTools: tableToolsState(),
		options: shownOptions(),
		highlighter: highlighter(),
		recentSymbols: recentSymbols(),
		taskPane: sidePaneName(),
		selectionPane: selectionPaneState(),
		stylesPane: stylesPane(),
	};
}

/** Loads the fonts that the document's layout is measured with, and has its page numbers and the shapes resized to fit their text follow it. */
async function settleLayout(): Promise<void> {
	for (let count = 0; count < MOST_LAYOUTS; count += 1) {
		currentLayout();
		if (!(await loadWantedFonts()) && !followPages() && !followText()) return;
	}
}

/** Opens the dictionaries that the document's spelling is checked with. */
async function settleSpelling(): Promise<void> {
	misspellings();
	await loadWantedDictionaries();
}

/** Does what follows a change of another person's, as after a call. */
async function settleChanges(): Promise<void> {
	endCropElsewhere();
	endRemovingElsewhere();
	await settleLayout();
	await settleSpelling();
}

/** Does what a call asks. A problem it meets shows until the next call; a question is the interface's to ask. */
async function answer<Result>(action: () => Result | Promise<Result>): Promise<Result> {
	setProblem(null);
	try {
		const result = await action();
		revealSelection();
		endCropElsewhere();
		endRemovingElsewhere();
		await settleLayout();
		await settleSpelling();
		await keepSession();
		showOwnPlace();
		return result;
	} catch (error) {
		const isProblem = !(error instanceof Question || error instanceof Cancelled);
		if (isProblem && error instanceof Error) setProblem(error.message);
		throw error;
	}
}

/** Opens a file of any type that Press reads in place of the document. */
function openAny(file: HeadlessFile): void {
	if (isTextFile(file)) openTextFile(file);
	else openFile(file);
}

function runCommand(id: string, args: Arguments): unknown {
	const command = COMMANDS.get(id);
	if (command === undefined) throw new Error(t("problem.no-command", { command: id }));
	if (command.disabled?.(args)) return undefined;
	const result = command.run(args);
	paintAfter(id);
	highlightAfter(id);
	return result;
}

/**
 * Press without its interface. The open document is the tool's one model, so a new session starts
 * with an empty one, or with the one that `platform` last kept.
 */
export async function createSession(
	platform?: HeadlessPlatform,
): Promise<HeadlessSession<PressSessionState>> {
	await loadOptions(platform);
	await loadNewDocumentDefaults(platform);
	await loadCustomDictionary(platform);
	await loadCustomSchemes(platform);
	await loadCustomStyleSets(platform);
	startSession();
	startClipboard();
	startFontChoices();
	startPainter();
	startHighlighter();
	startBoxChoices();
	startPictureAdjust();
	startBulletChoices();
	startNumberChoices();
	startTableChoices();
	startTableTools();
	startBrowsing();
	startSearch();
	startNavigation();
	startOutline();
	startAdvancedFind();
	startSymbols();
	startWordCount();
	startSpelling();
	startViews();
	setRulers(false);
	startTracking();
	startComments();
	resetShapes();
	forgetColours();
	startAlign();
	startStylesPane();
	closeStyleDialog();
	startGroups();
	startAltText();
	startSelectionPane();
	startCrop();
	startRemoveBackground();
	await restoreSession(platform);
	followSession({
		take: takeInDocument,
		async settle() {
			await settleChanges();
			showOwnPlace();
		},
	});
	meetOthers(platform);
	await settleLayout();
	await settleSpelling();
	return {
		open: ([file]) =>
			answer(() => {
				if (file !== undefined) openAny(file);
			}),
		run: (id, args = {}) => answer(() => runCommand(id, args)),
		state,
		save: (options = {}) =>
			answer(() => (asksForPdf(options) ? exportPdf(options) : saveDocument(options))),
		commands: () => ["open", "save", ...COMMANDS.keys()],
		read: () => documentText(documentState()),
		dismissProblem: () => setProblem(null),
	};
}
