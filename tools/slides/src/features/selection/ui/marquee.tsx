import { createSignal, Show } from "solid-js";
import { clickMode } from "../../../model/click-mode.ts";
import { followPress } from "../../../model/follow-press.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { draggedArea } from "../logic/dragged-area.ts";
import "./marquee.css";

function pointOf(event: MouseEvent): { x: number; y: number } {
	return { x: event.clientX, y: event.clientY };
}

/** What the slide editor holds that takes a press itself: the objects, and their handles. */
const PRESSED_PARTS = "[data-object], [data-rotates], [data-sizes], [data-line-end]";

/** Whether the pointer is on one of the scroll bars of an element. */
function isOnScrollBar({ clientX, clientY }: MouseEvent, element: Element): boolean {
	const { left, top } = element.getBoundingClientRect();
	const [across, down] = [clientX - left - element.clientLeft, clientY - top - element.clientTop];
	const isInside = across >= 0 && across < element.clientWidth;
	return !isInside || down < 0 || down >= element.clientHeight;
}

/** Whether the pointer is pressed on an empty part of the slide editor, with its main button. */
function startsDrag(event: MouseEvent, region: HTMLElement | undefined): boolean {
	const { button, target } = event;
	if (button !== 0 || !(target instanceof Element)) return false;
	if (target === region && isOnScrollBar(event, target)) return false;
	return target.closest(PRESSED_PARTS) === null;
}

/** Selects the objects inside the dragged rectangle, or after a click none. With Shift or Ctrl held, a click changes nothing. */
function selectDragged(
	session: Session,
	area: ReturnType<typeof draggedArea>,
	mode: ReturnType<typeof clickMode>,
): void {
	if (area !== null) runCommand(session, "select.area", { ...area, mode });
	else if (mode === "single") runCommand(session, "object.select", { objects: [] });
}

/** The rectangle dragged from an empty part of the slide editor, which selects the objects inside it. A click there selects none. */
export function Marquee(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	const [drag, setDrag] = createSignal<Parameters<typeof draggedArea>[0] | null>(null);
	let slide: HTMLDivElement | undefined;
	const area = () => {
		const dragged = drag();
		const corner = slide?.getBoundingClientRect();
		if (dragged === null || corner === undefined) return null;
		return draggedArea(dragged, corner, props.scale);
	};
	const start = (event: MouseEvent) => {
		if (!startsDrag(event, props.region)) return;
		event.preventDefault();
		props.region?.focus({ preventScroll: true });
		setDrag({ from: pointOf(event), to: pointOf(event) });
	};
	const move = (event: MouseEvent) =>
		setDrag((dragged) => dragged && { ...dragged, to: pointOf(event) });
	const release = (event: MouseEvent) => {
		if (drag() === null) return;
		const dragged = area();
		setDrag(null);
		selectDragged(props.session, dragged, clickMode(event));
	};
	const answers = { press: start, follow: move, release, cancel: () => setDrag(null) };
	// A finger scrolls there.
	followPress(
		() => props.region,
		answers,
		() => false,
	);
	return (
		<div ref={slide} class="selection-layer">
			<Show when={area()}>
				{(shown) => (
					<div
						class="marquee"
						style={objectPlace({ ...shown(), rotation: 0 }, undefined, props.scale)}
					/>
				)}
			</Show>
		</div>
	);
}
