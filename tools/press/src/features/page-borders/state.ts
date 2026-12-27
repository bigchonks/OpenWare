import { openBordersTab } from "../../model/borders-dialog.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import type { CommandState } from "../../model/command-actions.ts";
import { cursorPage, laidPageAt } from "../../model/cursor-page.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { changeSections } from "../../model/edit-sections.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	drawnPageSides,
	openedPageBorder,
	type PageBorderSettings,
	pageBorderSettings,
	WHOLE_DOCUMENT,
	withPageBorders,
} from "../../model/page-border-settings.ts";
import { readBorderFit, readPageBorders } from "../../model/page-borders.ts";
import type { Section } from "../../model/sections.ts";
import { isKindSelected } from "../../model/selected-kind.ts";
import { selectedSections } from "../../model/selected-sections.ts";
import { switchSetting } from "../../model/settings.ts";
import { findChild } from "../../model/xml.ts";
import { t } from "../../text.ts";

const COMMAND = "design.page-borders";

/** The kinds of object that no page border is drawn beside while one is selected. */
const SHAPES: ReadonlySet<string> = new Set(["shape", "text-box", "connector", "smartart"]);

/** The sections that the selection touches, or that of the page with the cursor where it is in a note. */
function touchedSections(): readonly Section[] {
	const touched = selectedSections();
	if (touched.length > 0) return touched;
	const { section } = laidPageAt(cursorPage());
	return currentDocument().sections.slice(section - 1, section);
}

/** What the Page Border tab shows once `typed` is typed into it, which without that is the border that the section has. */
export function shownPageBorder(typed: Arguments): PageBorderSettings {
	const document = currentDocument();
	const { theme } = document.looks;
	const borders = readPageBorders(touchedSections()[0]?.element, theme);
	return pageBorderSettings(typed, openedPageBorder(borders, readBorderFit(document)), theme);
}

/** The package with the settings that a document has for all its page borders. */
function withFit(
	pack: OfficePackage,
	{ main }: OpenDocument,
	settings: PageBorderSettings,
): OfficePackage {
	const switches = [
		{ name: "w:bordersDoNotSurroundHeader", on: !settings.surroundHeader },
		{ name: "w:bordersDoNotSurroundFooter", on: !settings.surroundFooter },
		{ name: "w:alignBordersAndEdges", on: settings.alignEdges },
	];
	return switches.reduce((changed, each) => switchSetting(changed, main, each), pack);
}

function drawPageBorders(settings: PageBorderSettings): void {
	const document = currentDocument();
	const { theme } = document.looks;
	const chosen = settings.applyTo === WHOLE_DOCUMENT ? document.sections : touchedSections();
	const isDrawn = drawnPageSides(settings).length > 0;
	const sections = chosen.filter(({ element }) => isDrawn || findChild(element, "w:pgBorders"));
	if (sections.length === 0) return;
	const pack = changeSections(document, sections, (setup) =>
		withPageBorders(setup, settings, theme),
	);
	applyEdit({
		name: t("page-borders.menu"),
		pack: isDrawn ? withFit(pack, document, settings) : pack,
		selection: selection(),
		repeat: () => drawPageBorders(settings),
	});
}

export const commands: Commands = {
	[COMMAND]: {
		run: (args) => drawPageBorders(shownPageBorder(args)),
		disabled: () => isReadOnly() || isKindSelected(SHAPES),
		dialog: (typed) => ({ ...shownPageBorder(typed) }),
	},
};

/** The item of the Design menu, as the session's state has it now. */
export function pageBordersAction({ disabled }: CommandState): MenuAction {
	return {
		label: t("page-borders.menu"),
		disabled: disabled.includes(COMMAND),
		run: () => openBordersTab("page"),
	};
}
