import { createSignal, For, Show } from "solid-js";
import { chosenShape } from "../../../model/chosen-shape.ts";
import type { DrawnFrame } from "../../../model/drawn-shape.ts";
import { listen } from "../../../model/listen.ts";
import { pathData } from "../../../model/outline-path.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { galleryShape, type ShapeId } from "../../../model/shape-gallery.ts";
import type { Point } from "../../../model/turn-point.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { draggedFrame } from "../state.ts";
import "./shape-drawing.css";

/** How far the pointer moves, in pixels, before a press is a drag and no click. */
const DRAG_DISTANCE = 4;

interface Drag {
	readonly from: Point;
	readonly to: Point;
	/** Whether the pointer has gone far enough for a drag. */
	readonly isDrag: boolean;
	readonly shift: boolean;
	readonly ctrl: boolean;
}

function isHeld(event: MouseEvent): Pick<Drag, "shift" | "ctrl"> {
	return { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey };
}

/** The outline of the shape that is being drawn. */
function DrawnShape(props: { id: ShapeId; frame: DrawnFrame; scale: number }) {
	const width = () => props.frame.width * props.scale;
	const height = () => props.frame.height * props.scale;
	const parts = () =>
		presetOutline({
			preset: galleryShape(props.id).preset,
			adjustments: {},
			width: width(),
			height: height(),
		});
	return (
		<svg
			class="shape-drawing__shape"
			aria-hidden="true"
			style={{
				left: `${props.frame.left * props.scale}px`,
				top: `${props.frame.top * props.scale}px`,
				width: `${width()}px`,
				height: `${height()}px`,
				transform: `scale(${props.frame.flipH ? -1 : 1}, ${props.frame.flipV ? -1 : 1})`,
				"transform-origin": `${width() / 2}px ${height() / 2}px`,
			}}
		>
			<For each={parts()}>{(part) => <path d={pathData(part.path)} />}</For>
		</svg>
	);
}

/** Runs the command for a drag that ended, or for a click. */
function drawDragged(session: Session, { from, to, isDrag, shift, ctrl }: Drag): void {
	const end = isDrag ? { toX: to.x, toY: to.y, shift, ctrl } : {};
	runCommand(session, "shape.draw", { ...from, ...end });
}

/** The layer over the slide that takes the pointer while a shape is chosen. */
function DrawingLayer(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
	id: ShapeId;
}) {
	const [drag, setDrag] = createSignal<Drag | null>(null);
	const [layer, setLayer] = createSignal<HTMLElement>();
	const press = (event: MouseEvent) => {
		const element = layer();
		if (event.button !== 0 || element === undefined) return;
		event.preventDefault();
		// The slide editor would select what is under the pointer.
		event.stopPropagation();
		props.region?.focus({ preventScroll: true });
		const from = pointOnLayer(event, element, props.scale);
		setDrag({ from, to: from, isDrag: false, ...isHeld(event) });
	};
	const follow = (event: MouseEvent) => {
		const [now, element] = [drag(), layer()];
		if (now === null || element === undefined) return;
		const to = pointOnLayer(event, element, props.scale);
		const distance = Math.hypot(to.x - now.from.x, to.y - now.from.y) * props.scale;
		setDrag({
			from: now.from,
			to,
			isDrag: now.isDrag || distance >= DRAG_DISTANCE,
			...isHeld(event),
		});
	};
	const release = (event: MouseEvent) => {
		follow(event);
		const drawn = drag();
		setDrag(null);
		if (drawn !== null) drawDragged(props.session, drawn);
	};
	const frame = () => {
		const now = drag();
		return now?.isDrag ? draggedFrame(props.id, now.from, now.to, now) : undefined;
	};
	listen(layer, "mousedown", press);
	listen(() => document, "mousemove", follow);
	listen(() => document, "mouseup", release);
	return (
		<div ref={setLayer} class="shape-drawing" aria-hidden="true">
			<Show when={frame()}>
				{(drawn) => <DrawnShape id={props.id} frame={drawn()} scale={props.scale} />}
			</Show>
		</div>
	);
}

/** Draws the chosen shape where the pointer clicks or drags on the slide, showing it as it is dragged. */
export function ShapeDrawing(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	return (
		<Show when={chosenShape()}>
			{(id) => (
				<DrawingLayer session={props.session} region={props.region} scale={props.scale} id={id()} />
			)}
		</Show>
	);
}
