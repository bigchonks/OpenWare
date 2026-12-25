import { copySlides } from "./copy-slides.ts";
import { changePresentation, documentPackage, isSelected, slides } from "./document.ts";
import type { OfficePackage } from "./package.ts";
import type { DrawnSlide } from "./presentation.ts";
import { removeSlides } from "./remove-slides.ts";

/** The paths of the selected slides, in order. */
export function selectedPaths(): string[] {
	return slides()
		.filter(isSelected)
		.map((slide) => slide.path);
}

/** Copies the selected slides so that the first copy is at `index`, counting from 0, and selects the copies. */
export function copySelectedSlides(index: number): void {
	const pack = documentPackage();
	if (pack === null) return;
	const copied = copySlides(pack, selectedPaths(), index);
	changePresentation(copied.pack, copied.paths);
}

/** Copies the selected slides after the last of them, and selects the copies. */
export function duplicateSelectedSlides(): void {
	copySelectedSlides(slides().findLastIndex(isSelected) + 1);
}

/** Changes the presentation to `left`, which lacks the slides at `gone`, and selects the one after them, or before them at the end. */
export function changeWithout(left: OfficePackage, gone: ReadonlySet<string>): void {
	const all = slides();
	const isGone = ({ path }: DrawnSlide) => gone.has(path);
	const after = all.slice(all.findLastIndex(isGone) + 1);
	const next = after[0] ?? all.findLast((slide) => !isGone(slide));
	changePresentation(left, next === undefined ? [] : [next.path]);
}

/** Removes the selected slides. */
export function deleteSelectedSlides(): void {
	const pack = documentPackage();
	if (pack === null) return;
	const gone = new Set(selectedPaths());
	changeWithout(removeSlides(pack, gone), gone);
}
