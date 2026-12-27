import type { JSX } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { extentLanding } from "../../../shared/extent-landing.ts";
import { sectionHeaders } from "../../../shared/section-headers.ts";
import { DragToLine, type Landing, type LineDragged } from "../../../shared/ui/drag-to-line.tsx";

/** The landing for a pointer in the window: before a header, or after the last slide. */
function landingAt(area: Element, { y }: { readonly y: number }): Landing | null {
	const headers = sectionHeaders(area);
	const boxes = headers.map((header) => header.getBoundingClientRect());
	const [first] = boxes;
	const end = headers[0]?.parentElement?.lastElementChild?.getBoundingClientRect().bottom;
	if (first === undefined || end === undefined) return null;
	const extents = boxes.map(({ top }, index) => ({ top, bottom: boxes[index + 1]?.top ?? end }));
	const index = extentLanding(extents, y);
	return { index, left: first.left, width: first.width, top: extents[index]?.top ?? end };
}

/** The drag of a section by its header, which `session` moves. */
function draggedSection(session: () => Session): LineDragged {
	let from = 0;
	return {
		type: "application/x-openware-section",
		copies: false,
		start(target) {
			const header = target.closest<HTMLElement>(".section-header");
			if (header === null) return null;
			from = sectionHeaders(header.parentElement).indexOf(header);
			return header;
		},
		landingAt,
		drop(index) {
			// The section leaves its own place, so that those below it move up.
			const places = index > from ? index - from - 1 : from - index;
			const command = index > from ? "section.move-down" : "section.move-up";
			if (places > 0) runCommand(session(), command, { section: from + 1, places });
		},
	};
}

/** Lets a person drag the section headers inside it to move their sections, and shows a line where one will land. */
export function SectionDragging(props: { session: Session; children: JSX.Element }) {
	const dragged = draggedSection(() => props.session);
	return <DragToLine dragged={dragged}>{props.children}</DragToLine>;
}
