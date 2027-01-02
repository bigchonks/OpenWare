import type {
	HeadlessFile,
	HeadlessPlatform,
	HeadlessSession,
	SlidesHistory,
	SlidesOther,
	SlidesOutlineSlide,
	SlidesPaneItem,
	SlidesPaneSizes,
	SlidesPreview,
	SlidesShow,
	SlidesViewZoom,
	SlidesWindowPart,
} from "@openware/tool-sdk/headless";
import { accessibilityCommands, accessibilityStatus } from "./features/accessibility/state.ts";
import { type AlignTo, commands as align, alignTo, resetAlignTo } from "./features/align/state.ts";
import { commands as altText } from "./features/alt-text/state.ts";
import {
	commands as animations,
	previewState as effectsState,
} from "./features/animations/state.ts";
import { commands as background } from "./features/background/state.ts";
import { commands as bullets, pressedLists } from "./features/bullets/state.ts";
import { commands as changeShape } from "./features/change-shape/state.ts";
import { commands as clipboard, resetClipboard } from "./features/clipboard/state.ts";
import { commands as crop } from "./features/crop/state.ts";
import { commands as defaultShape } from "./features/default-shape/state.ts";
import { exportPdf } from "./features/export-pdf/state.ts";
import { commands as fill } from "./features/fill/state.ts";
import { commands as fillEffects } from "./features/fill-effects/state.ts";
import { commands as find } from "./features/find/state.ts";
import { commands as font, fontState, resetColours } from "./features/font/state.ts";
import { commands as fontDialog, pressedOffsets } from "./features/font-dialog/state.ts";
import { formatPainterCommands, resetFormatPainter } from "./features/format-painter/state.ts";
import { commands as formatPane } from "./features/format-pane/state.ts";
import { commands as group } from "./features/group/state.ts";
import { commands as headerFooter } from "./features/header-footer/state.ts";
import { commands as highlight, pressedEffects } from "./features/highlight/state.ts";
import { commands as layouts } from "./features/layouts/state.ts";
import { commands as lines } from "./features/lines/state.ts";
import { commands as links } from "./features/links/state.ts";
import { commands as moveResize } from "./features/move-resize/state.ts";
import { commands as newFrom } from "./features/new-from/state.ts";
import { commands as notes, notesPrompt } from "./features/notes/state.ts";
import { commands as order } from "./features/order/state.ts";
import { leavePeople, meetOthers, othersState, showOwnPlace } from "./features/others/state.ts";
import { commands as outline } from "./features/outline/state.ts";
import { outlineState, outlineViewCommands } from "./features/outline-view/state.ts";
import { focusedPart, paneSizes, commands as panes, resetPanes } from "./features/panes/state.ts";
import { commands as paragraph, pressedAlignments } from "./features/paragraph/state.ts";
import { commands as pictureAdjust } from "./features/picture-adjust/state.ts";
import { commands as pictureStyles } from "./features/picture-styles/state.ts";
import { commands as pictures } from "./features/pictures/state.ts";
import { commands as print } from "./features/print/state.ts";
import { commands as properties } from "./features/properties/state.ts";
import { commands as rotate } from "./features/rotate/state.ts";
import { commands as rulerGrid } from "./features/ruler-grid/state.ts";
import { commands as save, savePresentation, writePresentation } from "./features/save/state.ts";
import { commands as sections } from "./features/sections/state.ts";
import { commands as selection } from "./features/selection/state.ts";
import { commands as selectionPane, selectionPaneState } from "./features/selection-pane/state.ts";
import { sendCommands } from "./features/send-to/state.ts";
import {
	isStateNow,
	keepSession,
	leaveSession,
	readShared,
	restoreSession,
	sessionState,
} from "./features/session/state.ts";
import { commands as shapeEffects } from "./features/shape-effects/state.ts";
import { commands as shapeStyles } from "./features/shape-styles/state.ts";
import { commands as shapes } from "./features/shapes/state.ts";
import { resetShow, showCommands, showState, waitsForShow } from "./features/show/state.ts";
import { masterState, commands as slideMaster } from "./features/slide-master/state.ts";
import { commands as slideSize } from "./features/slide-size/state.ts";
import { commands as slides } from "./features/slides/state.ts";
import { recentSymbols, resetSymbols, commands as symbols } from "./features/symbols/state.ts";
import { commands as tableCells } from "./features/table-cells/state.ts";
import { commands as tableDesign } from "./features/table-design/state.ts";
import { commands as tableLayout } from "./features/table-layout/state.ts";
import { commands as tables } from "./features/tables/state.ts";
import { fitChangedText, commands as text } from "./features/text/state.ts";
import { commands as textCase } from "./features/text-case/state.ts";
import { commands as textLayout } from "./features/text-layout/state.ts";
import { customSchemeNames, commands as themeSchemes } from "./features/theme-schemes/state.ts";
import { commands as themes } from "./features/themes/state.ts";
import { followOthers, leaveOthers, takeTurn } from "./features/together/state.ts";
import { commands as transitionTiming } from "./features/transition-timing/state.ts";
import { previewState, commands as transitions } from "./features/transitions/state.ts";
import { historyCommands, historyState, type Runner, runAsStep } from "./features/undo/state.ts";
import {
	readingMoves,
	showNotesPage,
	commands as views,
	waitsForView,
} from "./features/views/state.ts";
import { openFile, statusText, commands as workspace } from "./features/workspace/state.ts";
import { commands as zoom } from "./features/zoom/state.ts";
import { resetShapes } from "./model/chosen-shape.ts";
import { type Arguments, type Command, Question } from "./model/command.ts";
import { resetCustomSchemes } from "./model/custom-schemes.ts";
import { closePresentation, documentPackage, setProblem } from "./model/document.ts";
import { followShapes } from "./model/follow-shapes.ts";
import { isMasterView } from "./model/master-view.ts";
import { selectedPictures, selectedTables } from "./model/object-selection.ts";
import { type PainterMode, painter } from "./model/painter.ts";
import { endPreview } from "./model/preview.ts";
import { documentText } from "./model/reading.ts";
import { recentColours } from "./model/recent-colours.ts";
import { resetSlideAids } from "./model/slide-aids.ts";
import { resetNumbering } from "./model/start-presentation.ts";
import { type DocumentState, documentState } from "./model/state.ts";
import { resetTableTools, tableTools } from "./model/table-tools.ts";
import { resetTaskPane } from "./model/task-pane.ts";
import { setNotesShown } from "./model/view.ts";
import { hasTaskPane, shownParts } from "./model/window-parts.ts";
import { currentZoom } from "./model/zoom.ts";
import { t } from "./text.ts";

/** Slides' state as this build answers it. */
export type SlidesSessionState = DocumentState & {
	readonly disabled: readonly string[];
	readonly menus: readonly string[];
	readonly recentColours: readonly string[];
	/** The symbols that Insert > Symbol inserted, the latest first. */
	readonly recentSymbols: readonly string[];
	/** What Arrange > Align lines objects up with now. */
	readonly alignTo: AlignTo;
	/** What the Selection pane lists, from the front of the slide to the back; empty while the pane does not show. */
	readonly selectionPane: readonly SlidesPaneItem[];
	/** The parts of the window that show now. */
	readonly shown: readonly SlidesWindowPart[];
	/** The part of the window that has the keyboard focus. */
	readonly focus: SlidesWindowPart;
	/** The sizes of the panes, in pixels. */
	readonly paneSizes: SlidesPaneSizes;
	/** What the status bar's Accessibility button reads. */
	readonly accessibility: string;
	/** What the empty Notes textbox reads. */
	readonly notesPrompt: string;
	/** What the Outline shows of each slide. */
	readonly outline: readonly SlidesOutlineSlide[];
	/** The zoom of the view that shows now. */
	readonly zoom: SlidesViewZoom;
	readonly history: SlidesHistory;
	/** The other people who work on the presentation now, and what they have selected. */
	readonly others: readonly SlidesOther[];
	/** Whether the Format Painter is on, for the next object or text alone or until it is turned off. */
	readonly painter: PainterMode | "off";
	/** The pen of the Table menu, and whether gridlines show. */
	readonly tableTools: ReturnType<typeof tableTools>;
	/** The running slide show, or null while none runs. */
	readonly show: SlidesShow | null;
	/** What the slide editor plays of the current slide, or null while nothing plays. */
	readonly preview: SlidesPreview | null;
} & ReturnType<typeof fontState> &
	ReturnType<typeof customSchemeNames> &
	ReturnType<typeof masterState>;

/** How Repeat runs the last command again. */
const RUNNER: Runner = {
	isDisabled(id) {
		const command = COMMANDS.get(id);
		return command === undefined || isDisabled(id, command);
	},
	run: runAndFit,
};

/** Writes the presentation as a file of the type that arguments name, which is a PDF or one that holds a presentation. */
function saveFile(args: Arguments): HeadlessFile | Promise<HeadlessFile> {
	return args.format === "pdf" ? exportPdf(args) : savePresentation(args);
}

/** Every command this build implements, by id: each feature's state.ts exports its own. */
const COMMANDS = new Map<string, Command>(
	Object.entries({
		...save,
		save: { ...save.save, run: saveFile },
		...workspace,
		...newFrom,
		...properties,
		...print,
		...sendCommands({
			pptx: () => writePresentation({ format: "pptx" }).file,
			pdf: () => exportPdf({}),
		}),
		...selection,
		...formatPainterCommands({
			objects: selection["object.select"],
			text: selection["text.select"],
			none: selection["select.none"],
		}),
		...clipboard,
		...find,
		...slides,
		...sections,
		...layouts,
		...text,
		...font,
		...fontDialog,
		...textCase,
		...highlight,
		...symbols,
		...headerFooter,
		...links,
		...paragraph,
		...textLayout,
		...bullets,
		...shapeStyles,
		...fill,
		...fillEffects,
		...outline,
		...shapeEffects,
		...formatPane,
		...moveResize,
		...rotate,
		...order,
		...selectionPane,
		...group,
		...align,
		...shapes,
		...defaultShape,
		...lines,
		...changeShape,
		...pictures,
		...crop,
		...pictureStyles,
		...pictureAdjust,
		...tables,
		...tableLayout,
		...tableCells,
		...tableDesign,
		...altText,
		...accessibilityCommands({
			earlier: order["arrange.send-backward"],
			later: order["arrange.bring-forward"],
		}),
		...themes,
		...themeSchemes,
		...background,
		...slideSize,
		...views,
		...rulerGrid,
		...outlineViewCommands({ type: selection["text.type"] }),
		...panes,
		...slideMaster,
		...notes,
		...zoom,
		...transitions,
		...transitionTiming,
		...animations,
		...showCommands(readingMoves),
		...historyCommands(RUNNER),
		"dialog.settings": { run: dialogSettings },
	}),
);

/** The values that the dialog of the command `args` names shows, with the settings given typed into it. */
function dialogSettings(args: Arguments): Arguments {
	const { command, settings = {} } = args;
	const dialog = typeof command === "string" ? COMMANDS.get(command)?.dialog : undefined;
	if (dialog === undefined) throw new Error(t("problem.no-dialog"));
	if (typeof settings !== "object" || settings === null || Array.isArray(settings)) {
		throw new Error(t("problem.settings"));
	}
	return dialog({ ...settings });
}

/** Whether a command's control is disabled now: by the command itself, or in a view that has no use for it, or while a show runs. */
function isDisabled(id: string, command: Command): boolean {
	return waitsForShow(id) || waitsForView(id) || (command.disabled?.() ?? false);
}

/** The ids of the commands whose controls are disabled now. */
function disabledCommands(): string[] {
	return [...COMMANDS].flatMap(([id, command]) => (isDisabled(id, command) ? [id] : []));
}

function state(): SlidesSessionState {
	const { fontBoxes, pressed } = fontState();
	return {
		...documentState(statusText()),
		...masterState(),
		...customSchemeNames(),
		disabled: disabledCommands(),
		menus: [
			...(isMasterView() ? [t("menu.slide-master")] : []),
			t("menu.file"),
			t("menu.edit"),
			t("menu.slide"),
			t("menu.format"),
			t("menu.arrange"),
			t("menu.insert"),
			t("menu.design"),
			t("menu.transitions"),
			t("menu.animations"),
			t("menu.slide-show"),
			t("menu.review"),
			t("menu.view"),
			...(selectedPictures().length === 0 ? [] : [t("menu.picture")]),
			...(selectedTables().length === 0 ? [] : [t("menu.table")]),
		],
		recentColours: recentColours(),
		recentSymbols: recentSymbols(),
		alignTo: alignTo(),
		selectionPane: hasTaskPane() ? selectionPaneState() : [],
		shown: shownParts(),
		// Read when they are asked for, as moving the focus or a divider changes nothing else.
		get focus() {
			return focusedPart();
		},
		get paneSizes() {
			return paneSizes();
		},
		accessibility: accessibilityStatus(),
		notesPrompt: notesPrompt(),
		outline: outlineState(),
		zoom: currentZoom(),
		history: historyState(RUNNER),
		others: othersState(),
		painter: painter(),
		tableTools: tableTools(),
		// Read when it is asked for, as an effect that plays changes it many times a second.
		get show() {
			return showState();
		},
		get preview() {
			return previewState() ?? effectsState();
		},
		fontBoxes,
		pressed: [
			...pressed,
			...pressedOffsets(),
			...pressedEffects(),
			...pressedAlignments(),
			...pressedLists(),
		],
	};
}

/** Does what a call asks. A problem it meets shows until the next call; a question is the interface's to ask. */
async function answer<Result>(action: () => Result | Promise<Result>): Promise<Result> {
	setProblem(null);
	try {
		return await action();
	} catch (error) {
		if (!(error instanceof Question) && error instanceof Error) setProblem(error.message);
		throw error;
	}
}

function runCommand(id: string, args: Arguments): unknown {
	const command = COMMANDS.get(id);
	if (command === undefined) throw new Error(t("problem.no-command", { command: id }));
	if (isDisabled(id, command)) return undefined;
	const result = runAsStep(id, command, args);
	showNotesPage();
	return result;
}

/** The commands that bring back what was fitted before. What Repeat runs is fitted as it runs. */
const RESTORING = new Set(["edit.undo", "edit.redo", "edit.undo-to"]);

/** The commands that change text on slides besides the current one. */
const CHANGING_EVERYWHERE = new Set(["edit.replace", "edit.replace-all"]);

/** Runs a command, then fits the text boxes whose text or size it changed, and has connectors follow the shapes it moved. A font that does not load leaves them as they are. */
async function runAndFit(id: string, args: Arguments): Promise<unknown> {
	const before = documentPackage();
	const result = await runCommand(id, args);
	const isChanged = documentPackage() !== before && !RESTORING.has(id);
	if (isChanged && before !== null) {
		await fitChangedText(before, CHANGING_EVERYWHERE.has(id)).catch(() => undefined);
		followShapes(before);
	}
	return result;
}

/** Answers a call, then saves what it changed in the Openware session that Slides runs in. What others change waits until then. */
function answerAndKeep<Result>(action: () => Result | Promise<Result>): Promise<Result> {
	return takeTurn(async () => {
		const result = await answer(action);
		await keepSession();
		showOwnPlace();
		return result;
	});
}

/** Opens what `platform` last kept, and shows from then on what others change in it. */
async function joinSession(platform: HeadlessPlatform): Promise<void> {
	const isKept = await restoreSession(platform);
	if (!isKept) return;
	followOthers(platform, {
		state: sessionState,
		isNow: isStateNow,
		read: readShared,
		shown: showOwnPlace,
	});
	meetOthers(platform);
}

/** The session that the open presentation belongs to: the one started or called last. */
let current: HeadlessSession<SlidesSessionState> | undefined;

/** Closes the presentation and forgets all that was chosen, as a session starts with neither. */
function startAfresh(): void {
	leaveOthers();
	leavePeople();
	leaveSession();
	closePresentation();
	resetNumbering();
	resetColours();
	resetSymbols();
	resetCustomSchemes();
	resetTaskPane();
	resetShapes();
	resetAlignTo();
	resetClipboard();
	resetFormatPainter();
	resetTableTools();
	resetShow();
	endPreview();
	setNotesShown(true);
	resetPanes();
	resetSlideAids();
}

/**
 * Slides without its interface. The open presentation is the tool's one model, so a new session
 * starts with none, or with the one that `platform` last kept, which takes a moment to read. A
 * session that is called after another one was started goes on from what its own platform kept.
 */
export function createSession(
	platform: HeadlessPlatform,
): Promise<HeadlessSession<SlidesSessionState>>;
export function createSession(): HeadlessSession<SlidesSessionState>;
export function createSession(
	platform?: HeadlessPlatform,
): HeadlessSession<SlidesSessionState> | Promise<HeadlessSession<SlidesSessionState>> {
	/** Settles once the session has its presentation back, or undefined while it has it. */
	let resuming: Promise<void> | undefined;
	const start = async (): Promise<void> => {
		current = session;
		startAfresh();
		if (platform !== undefined) await joinSession(platform);
	};
	const call = <Result>(action: () => Result | Promise<Result>): Promise<Result> => {
		if (current !== session && platform !== undefined) {
			resuming = start().finally(() => {
				resuming = undefined;
			});
		}
		// Answers at once where it can, as the interface shows what a command did right after it.
		if (resuming === undefined) return answerAndKeep(action);
		return resuming.then(() => answerAndKeep(action));
	};
	const session: HeadlessSession<SlidesSessionState> = {
		open: ([file]) =>
			call(() => {
				if (file !== undefined) openFile(file);
				showNotesPage();
			}),
		run: (id, args = {}) => call(() => runAndFit(id, args)),
		state,
		save: (options = {}) => call(() => saveFile(options)),
		commands: () => ["open", ...COMMANDS.keys()],
		read: () => documentText(documentState("")),
		dismissProblem: () => setProblem(null),
	};
	const started = start();
	return platform === undefined ? session : started.then(() => session);
}
