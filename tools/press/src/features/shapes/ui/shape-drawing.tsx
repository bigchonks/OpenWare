import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { chosenShape } from "../../../model/chosen-shape.ts";
import { runCommand } from "../../../model/command-actions.ts";
import type { DrawnFrame } from "../../../model/drawn-shape.ts";
import { pathData } from "../../../model/outline-path.ts";
import { nearPage, type Point } from "../../../model/page-arguments.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import { galleryShape, type ShapeId } from "../../../model/shape-gallery.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { draggedFrame, takesNoShape } from "../state.ts";
import "./shape-drawing.css";

/** How far the pointer moves, in CSS pixels, before a press is a drag and no click. */
const DRAG_DISTANCE = 4;

/** A drag that is under way. */
interface Drag {
	readonly from: Point;
	readonly to: Point;
	/** Whether the pointer has gone far enough for a drag. */
	readonly isDrag: boolean;
	readonly shift: boolean;
	readonly ctrl: boolean;
}

function heldKeys(event: MouseEvent): Pick<Drag, "shift" | "ctrl"> {
	return { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey };
}

/** The outline of the shape that is being drawn, in points from the page's corner. */
function DrawnShape(props: { id: ShapeId; frame: DrawnFrame }) {
	const parts = () => {
		const { width, height } = props.frame;
		const { preset } = galleryShape(props.id);
		return presetOutline({ preset, adjustments: {}, width, height });
	};
	const place = () => {
		const { left, top, width, height, flipH, flipV } = props.frame;
		const corner = `${left + (flipH ? width : 0)} ${top + (flipV ? height : 0)}`;
		return `translate(${corner}) scale(${flipH ? -1 : 1} ${flipV ? -1 : 1})`;
	};
	return (
		<g transform={place()}>
			<For each={parts()}>
				{(part) => <path class="shape-drawing__shape" d={pathData(part.path)} />}
			</For>
		</g>
	);
}

/** The size of a page in points. */
interface PageSize {
	readonly width: number;
	readonly height: number;
}

/** The point of a page under the pointer, and how many CSS pixels a point is there. */
function pointUnder(event: MouseEvent, layer: SVGSVGElement, { width, height }: PageSize) {
	const area = layer.getBoundingClientRect();
	const scale = area.width / width;
	const point = {
		x: nearPage((event.clientX - area.left) / scale, width),
		y: nearPage((event.clientY - area.top) / scale, height),
	};
	return { point, scale };
}

/** A drag once the pointer has moved on to a point. */
function draggedTo(before: Drag, event: MouseEvent, to: Point, scale: number): Drag {
	const { from } = before;
	const distance = Math.hypot(to.x - from.x, to.y - from.y) * scale;
	const isDrag = before.isDrag || distance >= DRAG_DISTANCE;
	return { from, to, isDrag, ...heldKeys(event) };
}

/** Runs the command for a drag that ended on a page, by its place from 0, or for a click. */
function drawDragged(session: HeadlessSession, page: number, drawn: Drag): void {
	const { from, to, isDrag, shift, ctrl } = drawn;
	const end = isDrag ? { toX: to.x, toY: to.y, shift, ctrl } : {};
	void runCommand(session, "shape.draw", { page: page + 1, ...from, ...end });
}

/** The layer over a page that takes the pointer while a shape is chosen. */
function DrawingLayer(props: { session: HeadlessSession; page: number; id: ShapeId }) {
	const [drag, setDrag] = createSignal<Drag | null>(null);
	let layer: SVGSVGElement | undefined;
	const size = () => shownLayout().pages[props.page] ?? { width: 1, height: 1 };
	/** Keeps a press from the pages, which would put the cursor under the pointer. */
	const keepPress = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	const press = (event: PointerEvent & { currentTarget: SVGSVGElement }) => {
		keepPress(event);
		if (event.button !== 0 || !event.isPrimary) return;
		focusDocument();
		const { point } = pointUnder(event, event.currentTarget, size());
		setDrag({ from: point, to: point, isDrag: false, ...heldKeys(event) });
	};
	const follow = (event: MouseEvent) => {
		const now = drag();
		if (now === null || layer === undefined) return;
		const { point, scale } = pointUnder(event, layer, size());
		setDrag(draggedTo(now, event, point, scale));
	};
	const release = (event: MouseEvent) => {
		follow(event);
		const drawn = drag();
		setDrag(null);
		if (drawn !== null) drawDragged(props.session, props.page, drawn);
	};
	const frame = () => {
		const now = drag();
		return now?.isDrag ? draggedFrame(props.id, now.from, now.to, now) : undefined;
	};
	onMount(() => {
		const listening = new AbortController();
		const { signal } = listening;
		document.addEventListener("pointermove", follow, { signal });
		document.addEventListener("pointerup", release, { signal });
		document.addEventListener("pointercancel", () => setDrag(null), { signal });
		onCleanup(() => listening.abort());
	});
	return (
		<svg
			ref={layer}
			class="shape-drawing"
			viewBox={`0 0 ${size().width} ${size().height}`}
			aria-hidden="true"
			on:pointerdown={press}
			on:mousedown={keepPress}
		>
			<Show when={frame()}>{(drawn) => <DrawnShape id={props.id} frame={drawn()} />}</Show>
		</svg>
	);
}

/** Draws the chosen shape where the pointer clicks or drags on a page, showing it as it is dragged. */
export function ShapeDrawing(props: { session: HeadlessSession; page: number }) {
	const chosen = () => (takesNoShape() ? undefined : chosenShape()?.id);
	return (
		<Show when={chosen()}>
			{(id) => <DrawingLayer session={props.session} page={props.page} id={id()} />}
		</Show>
	);
}
