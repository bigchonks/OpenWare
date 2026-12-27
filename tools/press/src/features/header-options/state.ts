import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, flag, numberWithin, optionalFlag, requiredChoice } from "../../model/arguments.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { editedPage } from "../../model/cursor-page.ts";
import {
	applyEdit,
	currentDocument,
	documentName,
	hidesBody,
	isReadOnly,
	selection,
	setHeaderPage,
	setHidesBody,
} from "../../model/document.ts";
import { documentInfo } from "../../model/document-info.ts";
import { changeSections } from "../../model/edit-sections.ts";
import { editedHeader, isBodyShown } from "../../model/edited-header.ts";
import { fieldRuns } from "../../model/field-runs.ts";
import { formattingMarks } from "../../model/formatting-marks.ts";
import {
	type HeaderPlace,
	type HeaderSide,
	headerIn,
	isSameHeader,
} from "../../model/header-place.ts";
import { insertAtCursor, takesNoInsertion } from "../../model/insert-at-cursor.ts";
import { layOut } from "../../model/layout.ts";
import { linkHeader, unlinkHeader } from "../../model/link-headers.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { numberedSections } from "../../model/numbered-sections.ts";
import { openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { withHeaderDistance } from "../../model/page-setup.ts";
import { WRITTEN_LEADERS } from "../../model/paragraph-tabs.ts";
import { storyAt } from "../../model/places.ts";
import { withoutProperties, withProperty } from "../../model/properties.ts";
import { cursorAt, type Selection } from "../../model/selection.ts";
import { switchSetting } from "../../model/settings.ts";
import { isLinkedHeader } from "../../model/state.ts";
import { isBareParagraph } from "../../model/watermarks.ts";
import { element, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const FIRST_PAGE = "header.different-first-page";
const ODD_EVEN = "header.different-odd-even";
const LINK = "header.link-to-previous";
const SHOW_TEXT = "header.show-document-text";
const POSITION = "header.position";
const ALIGNMENT_TAB = "header.alignment-tab";
const DOCUMENT_INFO = "header.document-info";

// The kinds of headers

/** The header or footer that is edited, as pages show it once the document is `pack`, its cursor staying where the page still shows the same one. */
function selectionAfter(pack: OfficePackage, edited: HeaderPlace, page: number): Selection {
	const { pages } = layOut(openDocument(pack), formattingMarks());
	const place = pages[Math.min(page, pages.length - 1)]?.[edited.side].place;
	if (place === undefined || isSameHeader(place, edited)) return selection();
	return cursorAt({ in: headerIn(place), paragraph: 1, offset: 0 });
}

/** Changes which pages have headers of their own. One that is edited gives way to the one that its page shows then. */
function changeKinds(name: string, pack: OfficePackage, repeat: () => void): void {
	const edited = editedHeader();
	if (edited === undefined) {
		applyEdit({ name, pack, selection: selection(), repeat });
		return;
	}
	const page = editedPage(edited);
	applyEdit({ name, pack, selection: selectionAfter(pack, edited, page), repeat });
	setHeaderPage(page);
}

/** Whether the first page of every section that the selection touches has headers of its own. */
function isFirstPageOwn(): boolean {
	return numberedSections(currentDocument()).every(({ firstDiffers }) => firstDiffers);
}

function setFirstPage(on: boolean): void {
	const document = currentDocument();
	const others = numberedSections(document).filter(({ firstDiffers }) => firstDiffers !== on);
	if (others.length === 0) return;
	const pack = changeSections(document, others, (setup) =>
		on ? withProperty(setup, element("w:titlePg")) : withoutProperties(setup, "w:titlePg"),
	);
	changeKinds(t("header-options.first-page"), pack, () => setFirstPage(on));
}

function setOddEven(on: boolean): void {
	const { pack, main, evenDiffers } = currentDocument();
	if (evenDiffers === on) return;
	const changed = switchSetting(pack, main, { name: "w:evenAndOddHeaders", on });
	changeKinds(t("header-options.odd-even"), changed, () => setOddEven(on));
}

// Linking

/** The header or footer that is edited where its section can link it to the one before. */
function linkablePlace(): HeaderPlace | undefined {
	const edited = editedHeader();
	return edited !== undefined && edited.section > 1 ? edited : undefined;
}

function isLinked(): boolean {
	const place = linkablePlace();
	return place !== undefined && isLinkedHeader(currentDocument(), place);
}

/** Whether a header or footer holds more than one empty paragraph and a watermark. */
function hasContent(place: HeaderPlace): boolean {
	const { blocks } = storyAt(currentDocument(), headerIn(place));
	return blocks.length > 1 || blocks.some(({ element: block }) => !isBareParagraph(block));
}

/** What linking asks before it deletes the header or footer that is edited. */
export function linkQuestion(): string {
	return editedHeader()?.side === "footer"
		? t("header-options.link-footer-question")
		: t("header-options.link-header-question");
}

/** Links the header or footer that is edited to the one before, or gives its section a copy of its own. */
function setLinked(on: boolean): void {
	const place = linkablePlace();
	if (place === undefined || isLinked() === on) return;
	const document = currentDocument();
	applyEdit({
		name: t("header-options.link"),
		pack: on ? linkHeader(document, place) : unlinkHeader(document, place),
		selection: on ? cursorAt({ in: headerIn(place), paragraph: 1, offset: 0 }) : selection(),
		repeat: () => setLinked(on),
	});
}

function link(args: Arguments): void {
	const on = optionalFlag(args, "on") ?? !isLinked();
	const isConfirmed = flag(args, "confirm");
	const place = linkablePlace();
	if (place === undefined) return;
	const deletesText = on && !isLinked() && hasContent(place);
	if (deletesText && !isConfirmed) throw new Question(linkQuestion());
	setLinked(on);
}

// Where headers stand

/** The least and the most that a header or footer may be from the edge of its page, in points. */
export const DISTANCE_RANGE = [0, 1584] as const;

/** How far the first section's header is from the top edge and its footer from the bottom one where nothing tells, in points. */
const USUAL_DISTANCE = 35.4;

export interface HeaderDistances {
	readonly header: number;
	readonly footer: number;
}

/** What Header and Footer Position opens with: the places in the first section that it is for. */
export function openedDistances(): HeaderDistances {
	const [section] = numberedSections(currentDocument());
	return section?.distance ?? { header: USUAL_DISTANCE, footer: USUAL_DISTANCE };
}

/** The distances that arguments give, without those they leave out. */
function givenDistances({ header, footer }: Arguments): {
	readonly [Side in HeaderSide]: number | undefined;
} {
	const read = (value: unknown, field: string) => {
		const [least, most] = DISTANCE_RANGE;
		const message = t("problem.field-between", { field, least, most });
		return numberWithin(value, DISTANCE_RANGE, message);
	};
	return {
		header: read(header, t("header-options.from-top")),
		footer: read(footer, t("header-options.from-bottom")),
	};
}

function placeHeaders(given: ReturnType<typeof givenDistances>): void {
	const document = currentDocument();
	const pack = changeSections(document, numberedSections(document), (setup, section) =>
		withHeaderDistance(setup, section, {
			header: given.header ?? section.distance.header,
			footer: given.footer ?? section.distance.footer,
		}),
	);
	applyEdit({
		name: t("header-options.position-title"),
		pack,
		selection: selection(),
		repeat: () => placeHeaders(given),
	});
}

/** What Header and Footer Position shows once `typed` is typed into it. */
function shownDistances(typed: Arguments): HeaderDistances {
	const [opened, given] = [openedDistances(), givenDistances(typed)];
	return { header: given.header ?? opened.header, footer: given.footer ?? opened.footer };
}

// What goes into headers

export const TAB_ALIGNMENTS = ["Left", "Centre", "Right"] as const;
export const TAB_EDGES = ["Margin", "Indent"] as const;
export const TAB_LEADERS = ["None", "Dots", "Dashes", "Underline", "Middle dots"] as const;

export interface AlignmentTab {
	readonly alignment: (typeof TAB_ALIGNMENTS)[number];
	readonly relativeTo: (typeof TAB_EDGES)[number];
	readonly leader: (typeof TAB_LEADERS)[number];
}

/** What the Alignment Tab dialog opens with. */
export const USUAL_TAB: AlignmentTab = { alignment: "Left", relativeTo: "Margin", leader: "None" };

/** What w:ptab calls each alignment and what it is relative to. */
const WRITTEN_ALIGNMENTS = { Left: "left", Centre: "center", Right: "right" } as const;
const WRITTEN_EDGES = { Margin: "margin", Indent: "indent" } as const;

/** What w:ptab calls a leader, as the leaders of tab stops are called. */
export function writtenLeader(leader: AlignmentTab["leader"]): string {
	return WRITTEN_LEADERS[leader === "Dashes" ? "Hyphens" : leader];
}

function tabSettings(args: Arguments): AlignmentTab {
	const { alignment, relativeTo, leader } = USUAL_TAB;
	return {
		alignment: choice(args, "alignment", { choices: TAB_ALIGNMENTS, usual: alignment }),
		relativeTo: choice(args, "relativeTo", { choices: TAB_EDGES, usual: relativeTo }),
		leader: choice(args, "leader", { choices: TAB_LEADERS, usual: leader }),
	};
}

function insertTab(settings: AlignmentTab): void {
	const tab = element("w:ptab", {
		"w:relativeTo": WRITTEN_EDGES[settings.relativeTo],
		"w:alignment": WRITTEN_ALIGNMENTS[settings.alignment],
		"w:leader": writtenLeader(settings.leader),
	});
	const make = (look: XmlElement | undefined) => [
		element("w:r", {}, look === undefined ? [tab] : [look, tab]),
	];
	insertAtCursor(
		t("header-options.insert-tab"),
		() => make,
		() => insertTab(settings),
	);
}

const INFO_ITEMS = ["author", "file-name", "title"] as const;

type InfoItem = (typeof INFO_ITEMS)[number];

/** The code of the field that tells each item. */
const INFO_CODES = { author: "AUTHOR", "file-name": "FILENAME", title: "TITLE" } as const;

function insertInfo(item: InfoItem): void {
	const code = INFO_CODES[item];
	const text = documentInfo(currentDocument().pack, code, documentName()) ?? "";
	insertAtCursor(
		t("header-options.info"),
		() => (look) => fieldRuns(code, text, look),
		() => insertInfo(item),
	);
}

/** Makes a command that inserts something into the header or footer that is edited. */
function insertingCommand(run: Command["run"]): Command {
	return { run, disabled: () => takesNoInsertion() || editedHeader() === undefined };
}

export const commands: Commands = {
	[FIRST_PAGE]: {
		run: (args) => setFirstPage(optionalFlag(args, "on") ?? !isFirstPageOwn()),
		disabled: () => isReadOnly(),
	},
	[ODD_EVEN]: {
		run: (args) => setOddEven(optionalFlag(args, "on") ?? !currentDocument().evenDiffers),
		disabled: () => isReadOnly(),
	},
	[LINK]: { run: link, disabled: () => isReadOnly() || linkablePlace() === undefined },
	[SHOW_TEXT]: {
		run: (args) => setHidesBody(!(optionalFlag(args, "on") ?? hidesBody())),
		disabled: () => editedHeader() === undefined,
	},
	[POSITION]: {
		run: (args) => placeHeaders(givenDistances(args)),
		disabled: () => isReadOnly(),
		dialog: (typed) => ({ ...shownDistances(typed) }),
	},
	[ALIGNMENT_TAB]: {
		...insertingCommand((args) => insertTab(tabSettings(args))),
		dialog: (typed) => ({ ...tabSettings(typed) }),
	},
	[DOCUMENT_INFO]: insertingCommand((args) => insertInfo(requiredChoice(args, "item", INFO_ITEMS))),
};

// The interface

type HeaderDialog = "position" | "tab" | "link";

/** The dialog that is open, or null while none is. */
const [openDialog, setOpenDialog] = createSignal<HeaderDialog | null>(null);

/** Whether a dialog of the headers is open. */
export function isSettingHeaders(): boolean {
	return openDialog() !== null;
}

export function isDialogOpen(dialog: HeaderDialog): boolean {
	return openDialog() === dialog;
}

export function closeDialog(): void {
	setOpenDialog(null);
}

/** Places the headers and footers as the dialog says and closes it. On a problem it stays open and shows that. */
export function acceptDistances(
	session: HeadlessSession,
	distances: HeaderDistances,
): Promise<void> {
	return acceptDialog(session, POSITION, { ...distances }, closeDialog);
}

/** Inserts the alignment tab that the dialog says and closes it. */
export function acceptTab(session: HeadlessSession, settings: AlignmentTab): Promise<void> {
	return acceptDialog(session, ALIGNMENT_TAB, { ...settings }, closeDialog);
}

/** Links the header or footer that is edited to the one before, in place of its own text. */
export function acceptLink(session: HeadlessSession): Promise<void> {
	return acceptDialog(session, LINK, { on: true, confirm: true }, closeDialog);
}

/** Links the header or footer that is edited or ends its link, and asks first where that deletes text. */
async function switchLink(session: HeadlessSession): Promise<void> {
	try {
		await session.run(LINK);
	} catch (error) {
		if (error instanceof Question) setOpenDialog("link");
	}
}

/** An item for what Press cannot do yet. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true };
}

function infoMenu(session: HeadlessSession, state: CommandState): MenuAction {
	const names = {
		author: t("header-options.author"),
		"file-name": t("header-options.file-name"),
		title: t("header-options.document-title"),
	};
	const items = INFO_ITEMS.map((item) => ({
		label: names[item],
		disabled: state.disabled.includes(DOCUMENT_INFO),
		run: () => void runCommand(session, DOCUMENT_INFO, { item }),
	}));
	const others = [t("header-options.property"), t("header-options.field")].map(unavailable);
	return { label: t("header-options.info"), submenu: [...items, ...others] };
}

/** The items of the Header & Footer menu that insert something, `pictures` being that of Insert, and those that say which pages show a header and where. */
export function headerOptionActions(
	session: HeadlessSession,
	state: CommandState,
	pictures: MenuAction,
) {
	const { plain } = commandActions(session, state);
	const opening = (command: string, label: string, dialog: HeaderDialog): MenuAction => ({
		...plain(command, label),
		run: () => void setOpenDialog(dialog),
	});
	const insert: MenuAction[] = [
		unavailable(t("header-options.date-time")),
		infoMenu(session, state),
		unavailable(t("header-options.quick-parts")),
		pictures,
	];
	const options: MenuAction[] = [
		{
			...plain(LINK, t("header-options.link")),
			checked: isLinked(),
			run: () => void switchLink(session),
		},
		{ ...plain(FIRST_PAGE, t("header-options.first-page")), checked: isFirstPageOwn() },
		{
			...plain(ODD_EVEN, t("header-options.odd-even")),
			checked: currentDocument().evenDiffers,
		},
		{ ...plain(SHOW_TEXT, t("header-options.show-text")), checked: isBodyShown() },
		opening(POSITION, t("header-options.position"), "position"),
		opening(ALIGNMENT_TAB, t("header-options.insert-tab"), "tab"),
	];
	return { insert, options };
}
