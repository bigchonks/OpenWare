import type { HeadlessSession, PressRange } from "@openware/tool-sdk/headless";
import { requiredChoice } from "../../model/arguments.ts";
import { carrySelection } from "../../model/carry-selection.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { cursorPage, laidPageAt } from "../../model/cursor-page.ts";
import { type ClockField, clockField, languageAt } from "../../model/date-fields.ts";
import { designSample } from "../../model/design-sample.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	selection,
	typingFormat,
} from "../../model/document.ts";
import { fieldRuns } from "../../model/field-runs.ts";
import type { HeaderPlace, HeaderSide } from "../../model/header-place.ts";
import {
	insertEdgeNumber,
	insertSideNumber,
	insertTextNumber,
} from "../../model/insert-page-number.ts";
import { replaceWithRuns } from "../../model/insert-runs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { notePlace } from "../../model/note-place.ts";
import { type OpenDocument, type OpenSection, openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	NUMBER_PLACES,
	NUMBER_POSITIONS,
	type NumberPosition,
	type PageNumberDesign,
} from "../../model/page-number-designs.ts";
import { placeholderAt } from "../../model/placeholders.ts";
import { paragraphAt } from "../../model/places.ts";
import { withoutPageNumbers } from "../../model/remove-page-numbers.ts";
import { selectedSections } from "../../model/selected-sections.ts";
import { cursorPlace, rangeOf } from "../../model/selection.ts";
import { currentLayout } from "../../model/state.ts";
import { view } from "../../model/view.ts";
import { t } from "../../text.ts";

const INSERT = "insert.page-number";
const REMOVE = "insert.remove-page-numbers";
const PAGE = "field.page";
const DATE = "field.date";
const TIME = "field.time";

/** Which of a page's header and footer holds the designs of each place outside the text. */
const SIDES = { top: "header", bottom: "footer", margins: "header" } as const;

/** Whether page numbers can be neither inserted nor removed: while Viewing, in a note, and in Web Layout, which shows no pages. */
function takesNoNumbers(): boolean {
	const where = cursorPlace(selection())?.in ?? null;
	return isReadOnly() || notePlace(where) !== undefined || view() === "web-layout";
}

/** The text that a field takes the place of, empty at a cursor, or undefined while cells or objects are selected. */
function fieldRange(): PressRange | undefined {
	const selected = selection();
	if (selected.kind !== "text") return undefined;
	return placeholderAt(currentDocument(), selected) ?? rangeOf(selected);
}

function takesNoField(): boolean {
	return isReadOnly() || selection().kind !== "text";
}

/** Makes a change to headers and footers that leaves selected what is. */
function changeHeaders(pack: OfficePackage, name: string, repeat: () => void): void {
	const before = currentDocument();
	const selected = carrySelection(before, openDocument(pack), selection());
	applyEdit({ name, pack, selection: selected, repeat });
}

/** Puts a design in the text in place of what is selected. */
function insertInText(design: PageNumberDesign): void {
	const range = fieldRange();
	if (range === undefined) return;
	const number = { design, pages: currentLayout().pages.length };
	applyEdit({
		...insertTextNumber(currentDocument(), range, number, typingFormat()),
		name: t("page-numbers.insert-page"),
		repeat: () => insertInText(design),
	});
}

/** Puts a design in the header or footer of the cursor's page. */
function insertInHeader(position: keyof typeof SIDES, design: PageNumberDesign): void {
	const place: HeaderPlace = laidPageAt(cursorPage())[SIDES[position]].place;
	const insert = position === "margins" ? insertSideNumber : insertEdgeNumber;
	const pack = insert(currentDocument(), place, design, currentLayout().pages.length);
	const repeat = () => insertInHeader(position, design);
	changeHeaders(pack, t("page-numbers.insert-page"), repeat);
}

/** The design of a place that a command's argument names. */
function designArgument({ design }: Arguments, position: NumberPosition): PageNumberDesign {
	if (typeof design !== "string") throw new Error(t("problem.text", { name: "design" }));
	const { designs } = NUMBER_PLACES[position];
	const found = Object.hasOwn(designs, design) ? designs[design] : undefined;
	if (found === undefined) throw new Error(t("problem.no-page-number", { name: design }));
	return found;
}

const insertNumber: Command = {
	run(args) {
		const position = requiredChoice(args, "position", NUMBER_POSITIONS);
		const design = designArgument(args, position);
		if (position === "current") insertInText(design);
		else insertInHeader(position, design);
	},
	disabled: takesNoNumbers,
};

/** The sections that the selection touches, or that of the cursor's page while it is in a text box. */
function touchedSections({ sections }: OpenDocument): readonly OpenSection[] {
	const selected = selectedSections();
	if (selected.length > 0) return selected;
	const { section } = laidPageAt(cursorPage());
	return sections.slice(section - 1, section);
}

function removeNumbers(): void {
	const document = currentDocument();
	const pack = withoutPageNumbers(document, touchedSections(document));
	if (pack === document.pack) return;
	changeHeaders(pack, t("page-numbers.remove"), removeNumbers);
}

/** What a field that is inserted reads until it is updated. */
interface NewField {
	readonly code: string;
	readonly text: string;
}

/** Makes a command that puts a field in place of the selected text, `read` telling which goes into a range. */
function fieldCommand(name: () => string, read: (range: PressRange) => NewField): Command {
	const insert = () => {
		const range = fieldRange();
		if (range === undefined) return;
		const { code, text } = read(range);
		const make = (look: Parameters<typeof fieldRuns>[2]) => fieldRuns(code, text, look);
		applyEdit({
			...replaceWithRuns(currentDocument(), range, typingFormat(), make),
			name: name(),
			repeat: insert,
		});
	};
	return { run: insert, disabled: takesNoField };
}

/** A field with the date or the time in the short format of the text it goes into. */
function clockAt(kind: ClockField, range: PressRange): NewField {
	const document = currentDocument();
	const { in: where, paragraph, start } = range;
	const block = paragraphAt(document, { in: where, paragraph, offset: start });
	return clockField(kind, new Date(), languageAt(document, block, start));
}

export const commands: Commands = {
	[INSERT]: insertNumber,
	[REMOVE]: { run: removeNumbers, disabled: takesNoNumbers },
	[PAGE]: fieldCommand(
		() => t("page-numbers.insert-page"),
		() => ({ code: "PAGE", text: String(cursorPage() + 1) }),
	),
	[DATE]: fieldCommand(
		() => t("page-numbers.insert-date"),
		(range) => clockAt("DATE", range),
	),
	[TIME]: fieldCommand(
		() => t("page-numbers.insert-time"),
		(range) => clockAt("TIME", range),
	),
};

/** The gallery of a place. */
function positionMenu(
	session: HeadlessSession,
	state: CommandState,
	position: NumberPosition,
): MenuAction {
	const { plain } = commandActions(session, state);
	const { name, designs } = NUMBER_PLACES[position];
	const side: HeaderSide = position === "current" ? "header" : SIDES[position];
	const submenu = Object.entries(designs).map(([id, design]) => ({
		...plain(INSERT, design.name()),
		// Drawn only once the menu is open.
		get picture() {
			return designSample(design, side);
		},
		run: () => void runCommand(session, INSERT, { position, design: id }),
	}));
	const hasNoPlace = position === "current" && takesNoField();
	return { label: name(), disabled: hasNoPlace, submenu };
}

/** The Page Number item of the Insert menu, and the actions of the keys, as the session's state has them now. */
export function pageNumberActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const remove = plain(REMOVE, t("page-numbers.remove"));
	const galleries = NUMBER_POSITIONS.map((position) => positionMenu(session, state, position));
	const menu: MenuAction = {
		label: t("page-numbers.menu"),
		disabled: remove.disabled,
		submenu: [...galleries, remove],
	};
	const keys = {
		page: plain(PAGE, t("page-numbers.insert-page"), "Alt+Shift+P"),
		date: plain(DATE, t("page-numbers.insert-date"), "Alt+Shift+D"),
		time: plain(TIME, t("page-numbers.insert-time"), "Alt+Shift+T"),
	};
	return { menu, keys };
}
