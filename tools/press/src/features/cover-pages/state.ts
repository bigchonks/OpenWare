import type { HeadlessSession, PressRange } from "@openware/tool-sdk/headless";
import { applyPageEdit } from "../../model/apply-page-edit.ts";
import { requiredText } from "../../model/arguments.ts";
import { breakRange, hasNoBreakPlace } from "../../model/break-place.ts";
import { carrySelection } from "../../model/carry-selection.ts";
import type { Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { COVER_DESIGNS, coverDesign } from "../../model/cover-designs.ts";
import { withCoverPage, withoutCoverPage } from "../../model/cover-page.ts";
import { coverSample } from "../../model/cover-sample.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { PAGE_BREAK } from "../../model/edit-inline.ts";
import type { Change } from "../../model/edit-text.ts";
import { editedHeader } from "../../model/edited-header.ts";
import { endPage } from "../../model/end-page.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { paragraphAt } from "../../model/places.ts";
import { cursorAt, cursorPlace, rangeOf, type Selection } from "../../model/selection.ts";
import { t } from "../../text.ts";

const INSERT = "insert.cover-page";
const REMOVE = "insert.remove-cover-page";
const BLANK = "insert.blank-page";

const START = cursorAt({ in: null, paragraph: 1, offset: 0 });

// The cover page

/** Whether a document has the place that the cursor is at in a selection. */
function hasPlace(document: OpenDocument, selected: Selection): boolean {
	const place = cursorPlace(selected);
	if (place === undefined) return true;
	try {
		return paragraphAt(document, place) !== undefined;
	} catch {
		return false;
	}
}

/** What stays selected once the cover page changes, or the start of the text where what was selected went with it. */
function selectionAfter(before: OpenDocument, after: OpenDocument): Selection {
	const selected = selection();
	// A header gives way to the one that its page shows then.
	if (editedHeader() !== undefined) return selected;
	const isLost = selected.kind !== "objects" && !hasPlace(after, cursorAt(textStart(selected)));
	if (isLost) return START;
	const carried = carrySelection(before, after, selected);
	return hasPlace(after, carried) ? carried : START;
}

/** The start of the text that a selection's cursor is in. */
function textStart(selected: Selection) {
	return { in: cursorPlace(selected)?.in ?? null, paragraph: 1, offset: 0 };
}

/** Changes the cover page as one step of Undo, unless that changes nothing. */
function changeCover(change: (document: OpenDocument) => OfficePackage): void {
	const document = currentDocument();
	const pack = change(document);
	if (pack === document.pack) return;
	applyPageEdit({
		name: t("cover-pages.menu"),
		pack,
		selection: selectionAfter(document, openDocument(pack)),
		repeat: () => changeCover(change),
	});
}

// The blank page

/** Ends the page before a range and the empty one after that, on which the cursor stays. */
function withBlankPage(range: PressRange): Change {
	const first = endPage(currentDocument(), range, PAGE_BREAK);
	const rest = cursorPlace(first.selection);
	if (rest === undefined) return first;
	const { pack, paragraph } = endPage(
		openDocument(first.pack),
		rangeOf(cursorAt(rest)),
		PAGE_BREAK,
	);
	return { pack, selection: cursorAt({ in: null, paragraph, offset: 0 }) };
}

function addBlankPage(): void {
	const range = hasNoBreakPlace() ? undefined : breakRange();
	if (range === undefined) return;
	applyEdit({ ...withBlankPage(range), name: t("cover-pages.blank-page"), repeat: addBlankPage });
}

export const commands: Commands = {
	[INSERT]: {
		run(args) {
			const name = requiredText(args, "design");
			const design = coverDesign(name);
			changeCover((document) => withCoverPage(document, name, design));
		},
		disabled: () => isReadOnly(),
	},
	[REMOVE]: { run: () => changeCover(withoutCoverPage), disabled: () => isReadOnly() },
	[BLANK]: { run: addBlankPage, disabled: hasNoBreakPlace },
};

// The interface

/** The Cover Page and Blank Page items of the Insert menu, as the session's state has them now. */
export function coverPageActions(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	const designs = COVER_DESIGNS.map(([name, design]) => ({
		...plain(INSERT, design.name()),
		// Drawn only once the menu is open.
		get picture() {
			return coverSample(design, currentDocument().looks.theme);
		},
		run: () => void runCommand(session, INSERT, { design: name }),
	}));
	return [
		{
			...plain(INSERT, t("cover-pages.menu")),
			submenu: [...designs, plain(REMOVE, t("cover-pages.remove"))],
		},
		plain(BLANK, t("cover-pages.blank-page")),
	];
}
