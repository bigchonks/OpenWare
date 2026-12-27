import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { applyPageEdit } from "../../model/apply-page-edit.ts";
import { APPLIED_TO, type AppliedTo, hasSelectedText, targetOf } from "../../model/apply-to.ts";
import { choice, flag, optionalSettings } from "../../model/arguments.ts";
import { hasNoBreakPlace } from "../../model/break-place.ts";
import { type Arguments, type Commands, Question } from "../../model/command.ts";
import { acceptDialog, type CommandState } from "../../model/command-actions.ts";
import { currentDocument, isReadOnly } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { keepPageDefault } from "../../model/new-document-defaults.ts";
import {
	changedLook,
	givenLook,
	openedLook,
	type PageLook,
	withPageLook,
	writtenStart,
} from "../../model/page-settings.ts";
import { selectedSections } from "../../model/selected-sections.ts";
import { settingsOf } from "../../model/settings.ts";
import { view } from "../../model/view.ts";
import { findChild } from "../../model/xml.ts";
import { t } from "../../text.ts";

const PAGE_SETUP = "layout.page-setup";
const SET_DEFAULT = "layout.page-setup-default";

/** What the Page Setup dialog sets. */
export interface PageSetupSettings extends PageLook {
	readonly applyTo: AppliedTo;
}

/** Whether no page can be set up: while Viewing, in a text box or a note, and in Web Layout, which shows no pages. */
function hasNoPages(): boolean {
	return isReadOnly() || selectedSections().length === 0 || view() === "web-layout";
}

/** How the pages of the first section that the selection touches are set up. */
function openedPages(): PageLook {
	const document = currentDocument();
	const section = selectedSections()[0] ?? document.sections[0];
	if (section === undefined) throw new Error(t("problem.no-text"));
	return openedLook(document, section);
}

/** What the arguments ask to be set up, and in which part of the document. */
function givenPages(args: Arguments): {
	readonly given: Partial<PageLook>;
	readonly applyTo: AppliedTo;
} {
	const usual = currentDocument().sections.length > 1 ? "This section" : "Whole document";
	return {
		given: givenLook(args),
		applyTo: choice(args, "applyTo", { choices: APPLIED_TO, usual }),
	};
}

/** What Page Setup shows once `typed` is typed into it, which without that is how the cursor's section is set up. */
export function shownPages(typed: Arguments): PageSetupSettings {
	const { given, applyTo } = givenPages(typed);
	return { ...changedLook(openedPages(), given), applyTo };
}

// The commands

function setUpPages({ given, applyTo }: ReturnType<typeof givenPages>): void {
	const { sectionStart } = changedLook(openedPages(), given);
	const { document, selected, sections } = targetOf(applyTo, writtenStart(sectionStart));
	const pack = withPageLook(document, sections, given);
	if (pack === currentDocument().pack) return;
	applyPageEdit({
		name: t("page-setup.title"),
		pack,
		selection: selected,
		repeat: () => setUpPages({ given, applyTo }),
	});
}

/** The question that Set As Default asks. */
export function defaultQuestion(): string {
	return t("page-setup.default-question");
}

async function setDefault(args: Arguments): Promise<void> {
	const asked = givenPages(optionalSettings(args, "settings") ?? {});
	if (!flag(args, "confirm")) throw new Question(defaultQuestion());
	const look = changedLook(openedPages(), asked.given);
	setUpPages(asked);
	await keepPageDefault({ ...look });
}

export const commands: Commands = {
	[PAGE_SETUP]: {
		run: (args) => setUpPages(givenPages(args)),
		disabled: hasNoPages,
		dialog: (typed) => ({ ...shownPages(typed) }),
	},
	[SET_DEFAULT]: { run: setDefault, disabled: hasNoPages },
};

// The interface

export type PageSetupTab = "margins" | "paper" | "layout";

/** The tab that the Page Setup dialog shows, or null while it is closed. */
const [pageSetupTab, setPageSetupTab] = createSignal<PageSetupTab | null>(null);

export { pageSetupTab };

export function openPageSetupTab(tab: PageSetupTab): void {
	setPageSetupTab(tab);
}

export function closePageSetup(): void {
	setPageSetupTab(null);
}

/** Whether the Page Setup dialog is open. */
export function isSettingPages(): boolean {
	return pageSetupTab() !== null;
}

/** What the dialog can be applied to now. A section can start at the cursor or hold the selected text only in the body. */
export function appliedChoices(): AppliedTo[] {
	if (hasSelectedText()) return ["Whole document", "This section", "Selected text"];
	if (hasNoBreakPlace()) return ["Whole document", "This section"];
	return ["Whole document", "This section", "This point forward"];
}

/** Whether the endnotes stand at the end of each section, where a section can hand its own on. */
export function endsSectionsWithNotes(): boolean {
	const { pack, main } = currentDocument();
	const place = findChild(settingsOf(pack, main), "w:endnotePr/w:pos");
	return place?.attributes["w:val"] === "sectEnd";
}

/** The settings of the dialog that others follow from. */
const LEADING = ["orientation", "multiplePages", "paperSize"] as const;

/** The settings that differ between two looks. */
function differences(before: PageLook, after: PageLook): Partial<PageLook> {
	const names = Object.keys(before) as (keyof PageLook)[];
	return Object.fromEntries(
		names.filter((name) => before[name] !== after[name]).map((name) => [name, after[name]]),
	);
}

/** What the dialog's command takes: only what was changed in it, as each section keeps the rest. */
function changedArguments({ applyTo, ...look }: PageSetupSettings): Arguments {
	const opened = openedPages();
	const changed = differences(opened, look);
	const leading = Object.fromEntries(
		LEADING.flatMap((name) => (changed[name] === undefined ? [] : [[name, changed[name]]])),
	);
	return { ...leading, ...differences(changedLook(opened, leading), look), applyTo };
}

/** Sets the pages up as the dialog says and closes it. On a problem it stays open and shows that. */
export function acceptPages(session: HeadlessSession, settings: PageSetupSettings): Promise<void> {
	return acceptDialog(session, PAGE_SETUP, changedArguments(settings), closePageSetup);
}

/** Sets the pages up as the dialog says, and those of new documents from now on. */
export function acceptPageDefault(
	session: HeadlessSession,
	settings: PageSetupSettings,
): Promise<void> {
	const args = { settings: changedArguments(settings), confirm: true };
	return acceptDialog(session, SET_DEFAULT, args, closePageSetup);
}

/** The items of the Layout menu and of its Margins and Size submenus that open the dialog. */
export function pageSetupItems({ disabled }: CommandState) {
	const opening = (label: string, tab: PageSetupTab): MenuAction => ({
		label,
		disabled: disabled.includes(PAGE_SETUP),
		run: () => openPageSetupTab(tab),
	});
	return {
		open: opening(t("page-setup.title"), "margins"),
		margins: opening(t("page-setup.custom-margins"), "margins"),
		size: opening(t("page-setup.more-sizes"), "paper"),
	};
}
