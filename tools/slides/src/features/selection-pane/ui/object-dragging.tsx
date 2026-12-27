import type { JSX } from "solid-js";
import { everyObject } from "../../../model/object-selection.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { extentLanding } from "../../../shared/extent-landing.ts";
import { DragToLine, type Landing, type LineDragged } from "../../../shared/ui/drag-to-line.tsx";
import { objectsBeside } from "../state.ts";

/** The places on the page of an object's row and of those of the objects in it that the list shows. */
function rowsOf(area: Element, object: DrawnObject): DOMRect[] {
	const names = new Set(everyObject([object]).map(({ name }) => name));
	return [...area.querySelectorAll<HTMLElement>("[data-listed]")]
		.filter((row) => names.has(row.dataset.listed ?? ""))
		.map((row) => row.getBoundingClientRect());
}

/** The landing for a pointer `y` pixels down the window: before one of the objects beside the one named, or after the last of them. */
function landingBeside(name: string, area: Element, y: number): Landing | null {
	const extents = objectsBeside(name).flatMap((object) => {
		const rows = rowsOf(area, object);
		const [first, last] = [rows[0], rows.at(-1)];
		if (first === undefined || last === undefined) return [];
		return [{ top: first.top, bottom: last.bottom, left: first.left, width: first.width }];
	});
	const index = extentLanding(extents, y);
	const [next, end] = [extents[index], extents.at(-1)];
	const beside = next ?? end;
	if (beside === undefined) return null;
	const { left, width } = beside;
	return { index, left, width, top: next === undefined ? beside.bottom : beside.top };
}

/** The drag of an object by its row, which `session` moves in the drawing order. */
function draggedObject(session: () => Session): LineDragged {
	let dragged = "";
	return {
		type: "application/x-openware-object",
		copies: false,
		start(target) {
			const row = target.closest<HTMLElement>("[data-listed]");
			dragged = row?.dataset.listed ?? "";
			return row;
		},
		landingAt: (area, { y }) => landingBeside(dragged, area, y),
		drop(index) {
			const from = objectsBeside(dragged).findIndex(({ name }) => name === dragged);
			// The object leaves its own place, so that those behind it move up.
			const to = index > from ? index : index + 1;
			if (to !== from + 1) runCommand(session(), "object.reorder", { object: dragged, to });
		},
	};
}

/** Lets a person drag the rows inside it to move their objects in the drawing order, and shows a line where one will land. */
export function ObjectDragging(props: { session: Session; children: JSX.Element }) {
	const dragged = draggedObject(() => props.session);
	return <DragToLine dragged={dragged}>{props.children}</DragToLine>;
}
