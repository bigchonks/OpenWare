import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { styleNamed } from "../../model/apply-style.ts";
import { optionalFlag, requiredText } from "../../model/arguments.ts";
import type { ChosenFormat } from "../../model/chosen-format.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { describeSettings } from "../../model/describe-format.ts";
import { currentDocument, select } from "../../model/document.ts";
import { findNamed } from "../../model/find-named.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { bulletLabel, type ListLevel } from "../../model/numbering.ts";
import { numberFormatText, numberName } from "../../model/numbers.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { selectionOfAll } from "../../model/selection.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import { canChangeStyle, openStyleDialog, type StyleDialog } from "../../model/style-dialogs.ts";
import { styleInstances } from "../../model/style-instances.ts";
import { currentStyles, listedLabel, styleLabel } from "../../model/style-list.ts";
import {
	type LISTED_FORMATTING,
	type StyleOptions,
	setStyleOptions,
	styleOptions,
	styleOptionsWith,
} from "../../model/style-options.ts";
import type { StyleEntry } from "../../model/styles.ts";
import { usedFontFormats, usedListLevels, usedParagraphFormats } from "../../model/used-formats.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const PANE = "style.pane";
const OPTIONS = "style.pane-options";
const SELECT_ALL = "style.select-all";
const APPLY = "style.apply";
const CLEAR = "text.clear-formatting";
const UPDATE = "style.update";
const GALLERY = "style.gallery";

// The pane

/** Whether the side panel shows the Styles pane. */
export function isStylesPaneOpen(): boolean {
	return sidePane() === "styles";
}

function showPane(on: boolean): void {
	if (on) setSidePane("styles");
	else if (isStylesPaneOpen()) setSidePane(null);
}

const pane: Command = {
	run: (args) => showPane(optionalFlag(args, "on") ?? !isStylesPaneOpen()),
	// Read Mode has no side panel for the pane.
	disabled: isReading,
	pressed: () => (isStylesPaneOpen() ? t("styles-pane.name") : undefined),
};

// What the pane lists

/** Something the pane lists, which a click on it applies to the selection by a command. */
export interface PaneEntry {
	/** What tells it from the others. */
	readonly key: string;
	readonly label: string;
	readonly command: string;
	readonly args: Arguments;
	/** The style that it is, unless it is formatting. */
	readonly style?: StyleEntry;
}

function styleEntry(style: StyleEntry): PaneEntry {
	const { id, name } = style;
	return {
		...{ key: `style ${id} ${name}`, label: listedLabel(style), style },
		...{ command: APPLY, args: { style: name } },
	};
}

/** An entry for formatting that is set beside styles. */
function formattingEntry(label: string, command: string, args: Arguments): PaneEntry {
	return { key: `${command} ${JSON.stringify(args)}`, label, command, args };
}

function paragraphEntry(format: ChosenFormat): PaneEntry {
	return formattingEntry(describeSettings(format), "format.paragraph", { ...format.paragraph });
}

function fontEntry(format: ChosenFormat): PaneEntry {
	return formattingEntry(describeSettings(format), "format.font", { ...format.font });
}

/** An entry for a level's bullet or number, or none for a number that no single command gives. */
function listEntries(level: ListLevel): PaneEntry[] {
	const bullet = bulletLabel(level);
	if (bullet !== undefined) {
		const label = t("styles-pane.bulleted", { bullet });
		return [formattingEntry(label, "paragraph.bullets", { style: bullet })];
	}
	const style = numberFormatText(level);
	if (style === undefined) return [];
	const label = t("styles-pane.numbered", { numbers: numberName(level) });
	return [formattingEntry(label, "paragraph.numbering", { style })];
}

type ListedFormatting = (typeof LISTED_FORMATTING)[number];

/** How the entries of each kind of formatting are read from a document. */
const FORMATTING: Readonly<Record<ListedFormatting, (document: OpenDocument) => PaneEntry[]>> = {
	paragraphFormatting: (document) => usedParagraphFormats(document).map(paragraphEntry),
	fontFormatting: (document) => usedFontFormats(document).map(fontEntry),
	bulletFormatting: (document) => usedListLevels(document).flatMap(listEntries),
};

/** The entries of the document's formatting that the options list, those that read the same once. */
function formattingEntries(options: StyleOptions): PaneEntry[] {
	const document = currentDocument();
	const kinds = Object.entries(FORMATTING).filter(([kind]) => options[kind as ListedFormatting]);
	const all = kinds.flatMap(([, read]) => read(document));
	const byLabel = new Map(all.map((entry) => [entry.label, entry]));
	return [...byLabel.values()].sort((one, other) => one.label.localeCompare(other.label));
}

/** What the pane lists, from the top: what clears formatting, the styles, then the formatting set beside them. */
export function paneEntries(): PaneEntry[] {
	const clear = formattingEntry(t("styles-pane.clear-all"), CLEAR, {});
	return [clear, ...currentStyles().map(styleEntry), ...formattingEntries(styleOptions())];
}

/** The names that the pane lists while it is open, or null. */
export function stylesPane(): string[] | null {
	return isStylesPaneOpen() ? paneEntries().map(({ label }) => label) : null;
}

/** What the pane shows of an entry's kind: ¶ for a style of paragraphs, a for one of text, and both for a linked one. */
export function entryMarks({ style }: PaneEntry): string {
	if (style === undefined) return "";
	if (style.type === "character") return "a";
	const isLinked = style.link !== undefined && !styleOptions().disableLinked;
	return isLinked ? "¶a" : "¶";
}

/** Applies an entry of the pane to the selection. */
export function applyEntry(session: HeadlessSession, { command, args }: PaneEntry): void {
	void runCommand(session, command, args);
}

/** Opens the pane, or leaves it open. */
export function openStylesPane(session: HeadlessSession): void {
	void runCommand(session, PANE, { on: true });
}

/** Closes the pane. */
export function closeStylesPane(session: HeadlessSession): void {
	void runCommand(session, PANE, { on: false });
}

// The options

const options: Command = {
	run: (args) => void setStyleOptions(styleOptionsWith(args)),
	disabled: isReading,
	dialog: (typed) => ({ ...styleOptionsWith(typed) }),
};

/** Changes one of the options that the pane shows itself. */
export function changeOption(session: HeadlessSession, changed: Arguments): void {
	void runCommand(session, OPTIONS, changed);
}

/** Whether the Style Pane Options dialog is open. */
const [isSettingPane, setIsSettingPane] = createSignal(false);

export { isSettingPane, setIsSettingPane };

/** Sets what the Style Pane Options dialog has. */
export function acceptOptions(session: HeadlessSession, typed: Arguments): Promise<void> {
	return acceptDialog(session, OPTIONS, typed, () => setIsSettingPane(false));
}

// Selecting every instance

const selectAll: Command = {
	run(args) {
		const style = styleNamed(requiredText(args, "style"));
		const { count, ranges } = styleInstances(currentDocument(), style);
		const selected = selectionOfAll(ranges);
		if (selected === undefined) throw new Error(t("problem.style-unused", { name: style.name }));
		select(selected);
		return count;
	},
	disabled: isReading,
};

export const commands: Commands = {
	[PANE]: pane,
	[OPTIONS]: options,
	[SELECT_ALL]: selectAll,
};

/** An item that opens a dialog for a style. */
function dialogItem(label: string, dialog: StyleDialog, disabled: boolean): MenuAction {
	return { label, disabled, run: () => openStyleDialog(dialog) };
}

/** What a right-click on a style offers, and its arrow in the pane. How often the style is used is counted once the menu shows it. */
export function styleMenu(session: HeadlessSession, style: StyleEntry): MenuAction[] {
	const name = listedLabel(style);
	const count = () => styleInstances(currentDocument(), style).count;
	const isFixed = !canChangeStyle(style.name);
	const own = { style: style.name };
	return [
		{
			label: t("styles-pane.update", { name }),
			disabled: isFixed || hasNoParagraph(),
			run: () => void runCommand(session, UPDATE, own),
		},
		dialogItem(t("styles-pane.modify"), { kind: "modify", ...own }, isFixed),
		{
			get label() {
				return t("styles-pane.select-all", { count: count() });
			},
			get disabled() {
				return count() === 0;
			},
			run: () => void runCommand(session, SELECT_ALL, { style: style.name }),
		},
		dialogItem(t("styles-pane.rename"), { kind: "rename", ...own }, isFixed),
		dialogItem(
			t("styles-pane.delete", { name }),
			{ kind: "delete", ...own },
			isFixed || !style.isCustom,
		),
		{
			label: style.isQuick ? t("styles-pane.remove-quick") : t("styles-pane.add-quick"),
			disabled: isFixed,
			run: () => void runCommand(session, GALLERY, { ...own, on: !style.isQuick }),
		},
	];
}

// Apply Styles

/** Whether the Apply Styles dialog is open. */
const [isApplying, setIsApplying] = createSignal(false);
/** How often the Apply Styles dialog was asked for. */
const [applyCalls, setApplyCalls] = createSignal(0);

export { applyCalls, isApplying, setIsApplying };

function openApplyStyles(): void {
	batch(() => {
		setIsApplying(true);
		setApplyCalls(applyCalls() + 1);
	});
}

/** What a box reads for the style with a name, or for a name that no style has. */
export function nameShown(name: string): string {
	const style = findNamed(currentStyles(), name);
	if (name === "") return "";
	return style === undefined ? styleLabel(name) : listedLabel(style);
}

/** Puts the selection in the style with a name. Resolves with whether it was, as the dialog shows the problem met. */
export async function applyNamed(session: HeadlessSession, style: string): Promise<boolean> {
	try {
		await session.run(APPLY, { style });
		return true;
	} catch {
		return false;
	}
}

/** Starts a session with neither the pane nor a dialog of styles open. */
export function startStylesPane(): void {
	batch(() => {
		showPane(false);
		setIsSettingPane(false);
		setIsApplying(false);
	});
}

/** The items of the Styles menu after the gallery, the button of the Styles toolbar and the keys, as the session's state has them now. */
export function stylesPaneActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	const show = toggle(PANE, t("styles-pane.name"), "Ctrl+Alt+Shift+S");
	const apply: MenuAction = {
		label: t("styles-pane.apply-styles"),
		shortcuts: ["Ctrl+Shift+S"],
		disabled: state.disabled.includes(APPLY),
		run: openApplyStyles,
	};
	return {
		menu: [apply, show],
		button: show,
		keys: { show, apply },
		styleMenu: (style: StyleEntry) => styleMenu(session, style),
	};
}
