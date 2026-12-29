import type { JSX } from "solid-js";
import { isSelected, slides } from "../../../model/document.ts";
import { isUprightPhone } from "../../../model/phone-layout.ts";
import { view } from "../../../model/view.ts";
import { slidePosition } from "../../../shared/slide-position.ts";
import { DragToLine, type Landing, type LineDragged } from "../../../shared/ui/drag-to-line.tsx";
import { landingPosition } from "../logic/landing-position.ts";
import { rowLanding } from "../logic/row-landing.ts";

type Run = (command: string, args: Readonly<Record<string, unknown>>) => void;

/** The line between two thumbnails: below the upper one where the slides join its section, and else above the lower one, whose section may have a header there. */
function lineTop(upper: DOMRect | undefined, lower: DOMRect | undefined, joinsUpper: boolean) {
	if (lower === undefined || (joinsUpper && upper !== undefined)) return upper?.bottom ?? 0;
	return lower.top;
}

/** The space between two pictures of the Slide Sorter, in pixels, whose middle the line stands in. */
const SORTER_GAP = 12;

/** The landing for a pointer among slides that lie in rows, as in the Slide Sorter, whose line stands beside a picture of the pointer's row. */
function rowsLanding(area: Element, pointer: { x: number; y: number }): Landing | null {
	const options = [...area.querySelectorAll("[role='option']")];
	const boxes = options.map((option) => option.getBoundingClientRect());
	const found = rowLanding(boxes, pointer);
	const [option, box] = [options[found?.beside ?? 0], boxes[found?.beside ?? 0]];
	if (found === null || option === undefined || box === undefined) return null;
	const position = slidePosition(option);
	return {
		index: found.isAfter ? position : position - 1,
		left: found.isAfter ? box.right + SORTER_GAP / 2 : box.left - SORTER_GAP / 2,
		top: box.top,
		height: box.height,
	};
}

/** The landing for a pointer in the thumbnail pane: before the first thumbnail whose middle is below it. */
function paneLanding(area: Element, { y }: { readonly y: number }, copy: boolean): Landing | null {
	const options = [...area.querySelectorAll("[role='option']")];
	const boxes = options.map((option) => option.getBoundingClientRect());
	const found = boxes.findIndex((box) => y < box.top + box.height / 2);
	const place = found === -1 ? boxes.length : found;
	const [upper, lower] = [boxes[place - 1], boxes[place]];
	const beside = lower ?? upper;
	if (beside === undefined) return null;
	const [before, after] = [options[place - 1], options[place]];
	const index = after === undefined ? slidePosition(before ?? area) : slidePosition(after) - 1;
	// Slides that come from above, and copies, join the section of the slide they land after.
	const joinsUpper = copy || slides().findIndex(isSelected) < index;
	return {
		index,
		left: beside.left,
		width: beside.width,
		top: lineTop(upper, lower, joinsUpper),
	};
}

/** Whether the slides lie side by side: in the Slide Sorter, and in the thumbnail pane of a phone held upright. */
function isInRows(): boolean {
	return view() === "slide-sorter" || isUprightPhone();
}

/** The drag of the selected slides, whose commands `run` runs. */
function draggedSlides(run: Run): LineDragged {
	return {
		type: "application/x-openware-slides",
		copies: true,
		start(target) {
			const option = target.closest("[role='option']");
			if (option === null) return null;
			const position = slidePosition(option);
			const slide = slides()[position - 1];
			if (slide !== undefined && !isSelected(slide)) run("slide.select", { slide: position });
			// The option itself is empty: the slide's picture lies beside it.
			return option.parentElement ?? option;
		},
		landingAt: (area, pointer, copy) =>
			isInRows() ? rowsLanding(area, pointer) : paneLanding(area, pointer, copy),
		drop: (index, copy) =>
			run("slide.move", { to: landingPosition(index, slides().map(isSelected), copy), copy }),
	};
}

/**
 * Lets a person drag the thumbnails inside it to move the selected slides, or to copy them with
 * Ctrl held, and shows a line where they will land. `run` runs a command for the thumbnail pane.
 */
export function SlideDragging(props: { run: Run; children: JSX.Element }) {
	const dragged = draggedSlides((command, args) => props.run(command, args));
	return <DragToLine dragged={dragged}>{props.children}</DragToLine>;
}
