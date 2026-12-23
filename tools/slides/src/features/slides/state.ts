import { addSlide } from "../../model/add-slide.ts";
import { numberFrom, optionalFlag, optionalText } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { copySlides } from "../../model/copy-slides.ts";
import {
	changePresentation,
	changeSlides,
	currentMaster,
	currentPosition,
	currentSlide,
	documentPackage,
	isSelected,
	slides,
} from "../../model/document.ts";
import { hideSlides } from "../../model/hide-slides.ts";
import type { Layout } from "../../model/presentation.ts";
import { removeSlides } from "../../model/remove-slides.ts";
import { onSlide } from "../../model/slide-command.ts";
import { orderSlides } from "../../model/slide-list.ts";
import { t } from "../../text.ts";
import { moveTo } from "./logic/move-to.ts";
import { moveUp } from "./logic/move-up.ts";

/** The layouts a new slide may have: those of the current slide's master, or of the first without slides. */
export function layoutsNow(): readonly Layout[] {
	return currentMaster()?.layouts ?? [];
}

/** The layout New Slide picks: Title and Content after a Title Slide, else the current slide's, or Title Slide without slides. */
function usualLayout(layouts: readonly Layout[]): Layout | undefined {
	const current = currentSlide()?.layout;
	if (current !== undefined && current.type !== "title") return current;
	const type = current === undefined ? "title" : "obj";
	return layouts.find((layout) => layout.type === type) ?? current ?? layouts[0];
}

function namedLayout(layouts: readonly Layout[], name: string): Layout {
	const layout = layouts.find((each) => each.name === name);
	if (layout === undefined) throw new Error(t("problem.no-layout", { name }));
	return layout;
}

function newSlide(args: Arguments): void {
	const pack = documentPackage();
	const layouts = layoutsNow();
	const name = optionalText(args, "layout");
	const layout = name === undefined ? usualLayout(layouts) : namedLayout(layouts, name);
	if (pack === null || layout === undefined) return;
	const added = addSlide(pack, layout, currentPosition() ?? 0);
	changePresentation(added.pack, [added.path]);
}

/** The paths of every slide, in order. */
function slidePaths(): string[] {
	return slides().map((slide) => slide.path);
}

/** The paths of the selected slides, in order. */
function selectedPaths(): string[] {
	return slides()
		.filter(isSelected)
		.map((slide) => slide.path);
}

/** Copies the selected slides so that the first copy is at `index`, counting from 0, and selects the copies. */
function copySelected(index: number): void {
	const pack = documentPackage();
	if (pack === null) return;
	const copied = copySlides(pack, selectedPaths(), index);
	changePresentation(copied.pack, copied.paths);
}

function deleteSelected(): void {
	const pack = documentPackage();
	if (pack === null) return;
	const all = slides();
	const after = all.slice(all.findLastIndex(isSelected) + 1);
	const next = after[0] ?? all.findLast((slide) => !isSelected(slide));
	const left = removeSlides(pack, new Set(selectedPaths()));
	changePresentation(left, next === undefined ? [] : [next.path]);
}

function hideSelected(args: Arguments): void {
	const pack = documentPackage();
	const isHidden = optionalFlag(args, "on") ?? !currentSlide()?.hidden;
	const paths = slides()
		.filter((slide) => isSelected(slide) && slide.hidden !== isHidden)
		.map((slide) => slide.path);
	if (pack !== null && paths.length > 0) changeSlides(hideSlides(pack, paths, isHidden));
}

/** Puts the slides in the order of `paths`. An order they are in already is no change. */
function arrange(paths: readonly string[]): void {
	const pack = documentPackage();
	const isSame = slidePaths().every((path, index) => path === paths[index]);
	if (pack !== null && !isSame) changeSlides(orderSlides(pack, paths));
}

/** Moves the selected slides so that the first of them is at `index`, counting from 0. */
function moveSelected(index: number): void {
	arrange(moveTo(slidePaths(), new Set(selectedPaths()), index));
}

function moveSelectedDown(): void {
	const upwards = moveUp(slidePaths().reverse(), new Set(selectedPaths()));
	arrange(upwards.reverse());
}

function moveOrCopy(args: Arguments): void {
	const copies = optionalFlag(args, "copy") ?? false;
	const count = slides().length;
	const staying = copies ? count : count - selectedPaths().length;
	const index = numberFrom(args, "to", { least: 1, most: staying + 1 }) - 1;
	if (copies) copySelected(index);
	else moveSelected(index);
}

export const commands: Commands = {
	"slide.new": { run: newSlide, disabled: () => layoutsNow().length === 0 },
	"slide.duplicate": onSlide(() => copySelected(slides().findLastIndex(isSelected) + 1)),
	"slide.delete": onSlide(deleteSelected),
	"slide.hide": onSlide(hideSelected),
	"slide.move-up": onSlide(() => arrange(moveUp(slidePaths(), new Set(selectedPaths())))),
	"slide.move-down": onSlide(moveSelectedDown),
	"slide.move-to-start": onSlide(() => moveSelected(0)),
	"slide.move-to-end": onSlide(() => moveSelected(slides().length)),
	"slide.move": onSlide(moveOrCopy),
};
