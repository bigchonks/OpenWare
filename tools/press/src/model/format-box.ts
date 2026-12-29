import { t } from "../text.ts";
import type { BoxChange, BoxLook } from "./box-sides.ts";
import { cellBoxChanges, cellBoxes } from "./cell-box.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { applyEdit, currentDocument, selection } from "./document.ts";
import { type TableTarget, tableTarget } from "./edit-table.ts";
import { formatParagraphs, hasNoParagraph, selectedParagraphs } from "./format-paragraphs.ts";
import { formatSelection, shownLooks } from "./format-text.ts";
import { paragraphBox, withParagraphBox } from "./paragraph-box.ts";
import { runBox, withRunBox } from "./run-box.ts";
import { isEmpty } from "./selection.ts";
import type { GridArea } from "./table-grid.ts";
import { isWhole, selectedParts } from "./text-parts.ts";

/** What borders and shading go on, by the names that Apply to gives them. */
export const BOX_SCOPES = ["Paragraph", "Text", "Cell", "Table"] as const;

export type BoxScope = (typeof BOX_SCOPES)[number];

/** Whether a part of one paragraph is selected, and not all of it. */
function isPartSelected(): boolean {
	const selected = selection();
	if (selected.kind !== "text" || isEmpty(selected)) return false;
	const parts = selectedParts(currentDocument(), selected);
	const paragraphs = new Set(parts.map(({ paragraph }) => paragraph));
	return paragraphs.size === 1 && !parts.some(isWhole);
}

/** All of a table's grid. */
function wholeArea({ table, widths }: TableTarget): GridArea {
	return { top: 0, bottom: table.rows.length - 1, left: 0, right: widths.length - 1 };
}

/** The scopes that what is selected has. */
export function boxScopes(): readonly BoxScope[] {
	return tableTarget() === undefined ? ["Paragraph", "Text"] : BOX_SCOPES;
}

/** What borders and shading go on as nothing else is said: selected text that is part of a paragraph, cells in a table, and paragraphs elsewhere. */
export function usualScope(): BoxScope {
	if (isPartSelected()) return "Text";
	const target = tableTarget();
	if (target === undefined) return "Paragraph";
	const whole = wholeArea(target);
	const { top, bottom, left, right } = target.area;
	const isAll = top === 0 && bottom === whole.bottom && left === 0 && right >= whole.right;
	const isSelected = selection().kind === "cells";
	return isAll && isSelected ? "Table" : "Cell";
}

/** Whether there is nothing that a border can go round: while Viewing, and while an object is selected. */
export function hasNoBox(): boolean {
	return hasNoParagraph() || selection().kind === "objects";
}

/** The table with the cursor and the part of it that a scope is. Throws outside tables. */
function cellsOf(scope: BoxScope): { target: TableTarget; area: GridArea } {
	const target = tableTarget();
	if (target === undefined) throw new Error(t("problem.not-in-table"));
	return { target, area: scope === "Table" ? wholeArea(target) : target.area };
}

/** What is drawn now round and behind each thing that a scope holds. Throws for cells outside tables. */
export function boxLooks(scope: BoxScope): readonly BoxLook[] {
	const { looks } = currentDocument();
	if (scope === "Text") return shownLooks().map(runBox);
	if (scope === "Paragraph") {
		const paragraphs = selectedParagraphs();
		const isAlone = paragraphs.length === 1;
		return paragraphs.map((block) => paragraphBox(looks, block, isAlone));
	}
	const { target, area } = cellsOf(scope);
	return cellBoxes(target.table, area, looks);
}

/** Changes what is drawn round and behind cells, as one step to undo. */
function formatCells(name: string, scope: BoxScope, change: BoxChange): void {
	const { target, area } = cellsOf(scope);
	const { document, table } = target;
	const changes = cellBoxChanges(table, [area], change);
	if (changes.size === 0) return;
	const repeat = () => {
		if (tableTarget() !== undefined && !hasNoParagraph()) formatCells(name, scope, change);
	};
	applyEdit({
		name,
		pack: changeParagraphs(document, changes),
		selection: selection(),
		repeat,
	});
}

/** Changes what is drawn round and behind what a scope holds, as one step to undo. */
export function formatBox(name: string, scope: BoxScope, change: BoxChange): void {
	if (scope === "Text") {
		formatSelection(name, (formatting) => withRunBox(formatting, change));
	} else if (scope === "Paragraph") {
		formatParagraphs(name, (own, _, block) =>
			withParagraphBox(currentDocument().looks, block, own, change),
		);
	} else formatCells(name, scope, change);
}
