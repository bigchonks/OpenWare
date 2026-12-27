import { t } from "../text.ts";
import { breakRange, hasNoBreakPlace, splitText } from "./break-place.ts";
import { currentDocument, selection } from "./document.ts";
import { endSection } from "./edit-sections.ts";
import { type OpenDocument, type OpenSection, openDocument } from "./open-document.ts";
import { type Parted, partSection, startSectionAt } from "./part-section.ts";
import { isCell } from "./places.ts";
import { selectedSections } from "./selected-sections.ts";
import { isEmpty, rangeOf, type Selection } from "./selection.ts";

/** The parts of a document that a dialog can set pages up for. */
export const APPLIED_TO = [
	"Whole document",
	"This section",
	"This point forward",
	"Selected text",
] as const;

export type AppliedTo = (typeof APPLIED_TO)[number];

/** The sections that a dialog sets up, in a document that has them, and what is selected in that. */
export interface SetupTarget {
	readonly document: OpenDocument;
	readonly selected: Selection;
	readonly sections: readonly OpenSection[];
}

/** Whether text of the body itself is selected, which can have a section of its own. */
export function hasSelectedText(): boolean {
	const selected = selection();
	return selected.kind === "text" && selected.in === null && !isEmpty(selected);
}

/** The section that was parted from the text around it. */
function partedTarget({ document, first, selected }: Parted): SetupTarget {
	const section = document.sections.find(({ last }) => last >= first);
	return { document, selected, sections: section === undefined ? [] : [section] };
}

/** The selected text in a section of its own, which starts as `start` says, or every section that it runs through. */
export function selectedTarget(start: string): SetupTarget {
	const [document, selected, sections] = [currentDocument(), selection(), selectedSections()];
	if (selected.kind !== "text" || !hasSelectedText()) throw new Error(t("problem.select-text"));
	if (sections.length > 1) return { document, selected, sections };
	return partedTarget(partSection({ document, selected }, rangeOf(selected), start));
}

/** A section from the cursor on, in a table from the cursor's row on. */
function forwardParted(start: string): Parted {
	const range = breakRange();
	if (range === undefined || hasNoBreakPlace()) throw new Error(t("problem.no-text"));
	if (!isCell(range.in)) {
		const place = { paragraph: range.paragraph, offset: range.start };
		return startSectionAt({ document: currentDocument(), selected: selection() }, place, start);
	}
	const { pack, selection: selected, paragraph } = splitText(range);
	const document = openDocument(endSection(openDocument(pack), paragraph, start));
	return { document, first: paragraph + 1, selected };
}

/** The sections that a dialog is applied to. One that is parted from the text around it starts as `start` says, a value of w:type. */
export function targetOf(applyTo: AppliedTo, start: string): SetupTarget {
	const [document, selected] = [currentDocument(), selection()];
	switch (applyTo) {
		case "Whole document":
			return { document, selected, sections: document.sections };
		case "This section":
			return { document, selected, sections: selectedSections() };
		case "This point forward":
			return partedTarget(forwardParted(start));
		case "Selected text":
			return selectedTarget(start);
	}
}
