import type { HeadlessSession, PressRange } from "@openware/tool-sdk/headless";
import { requiredChoice } from "../../model/arguments.ts";
import { carrySelection } from "../../model/carry-selection.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { cursorPage, laidPageAt } from "../../model/cursor-page.ts";
import { type ClockField, clockField, languageAt } from "../../model/date-fields.ts";
import { designSample } from "../../model/design-sample.ts";
import { applyEdit, currentDocument, selection, typingFormat } from "../../model/document.ts";
import { fieldRuns } from "../../model/field-runs.ts";
import type { HeaderPlace, HeaderSide } from "../../model/header-place.ts";
import { insertAtCursor, rangeAtCursor, takesNoInsertion } from "../../model/insert-at-cursor.ts";
import {
	insertEdgeNumber,
	insertSideNumber,
	insertTextNumber,
} from "../../model/insert-page-number.ts";

import type { MenuAction } from "../../model/menu-action.ts";
import { numberedSections, takesNoNumbers } from "../../model/numbered-sections.ts";
import { openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	NUMBER_PLACES,
	NUMBER_POSITIONS,
	type NumberPosition,
	type PageNumberDesign,
} from "../../model/page-number-designs.ts";

import { paragraphAt } from "../../model/places.ts";
import { withoutPageNumbers } from "../../model/remove-page-numbers.ts";
import { currentLayout } from "../../model/state.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const INSERT = "insert.page-number";
const REMOVE = "insert.remove-page-numbers";
const PAGE = "field.page";
const DATE = "field.date";
const TIME = "field.time";

/** Which of a page's header and footer holds the designs of each place outside the text. */
const SIDES = { top: "header", bottom: "footer", margins: "header" } as const;

/** Makes a change to headers and footers that leaves selected what is. */
function changeHeaders(pack: OfficePackage, name: string, repeat: () => void): void {
	const before = currentDocument();
	const selected = carrySelection(before, openDocument(pack), selection());
	applyEdit({ name, pack, selection: selected, repeat });
}

/** Puts a design in the text in place of what is selected. */
function insertInText(design: PageNumberDesign): void {
	const range = rangeAtCursor();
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

function removeNumbers(): void {
	const document = currentDocument();
	const pack = withoutPageNumbers(document, numberedSections(document));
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
	const runsFor = (range: PressRange) => {
		const { code, text } = read(range);
		return (look?: XmlElement) => fieldRuns(code, text, look);
	};
	const insert = () => insertAtCursor(name(), runsFor, insert);
	return { run: insert, disabled: takesNoInsertion };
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
		() => ({ code: "PAGE", text: currentLayout().numbersOn(cursorPage()).text }),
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
	const hasNoPlace = position === "current" && takesNoInsertion();
	return { label: name(), disabled: hasNoPlace, submenu };
}

/** The Page Number item of the Insert menu, and the actions of the keys, as the session's state has them now, `format` being the item that opens Page Number Format. */
export function pageNumberActions(
	session: HeadlessSession,
	state: CommandState,
	format: MenuAction,
) {
	const { plain } = commandActions(session, state);
	const remove = plain(REMOVE, t("page-numbers.remove"));
	const galleries = NUMBER_POSITIONS.map((position) => positionMenu(session, state, position));
	const menu: MenuAction = {
		label: t("page-numbers.menu"),
		disabled: remove.disabled,
		submenu: [...galleries, format, remove],
	};
	const keys = {
		page: plain(PAGE, t("page-numbers.insert-page"), "Alt+Shift+P"),
		date: plain(DATE, t("page-numbers.insert-date"), "Alt+Shift+D"),
		time: plain(TIME, t("page-numbers.insert-time"), "Alt+Shift+T"),
	};
	return { menu, keys };
}
