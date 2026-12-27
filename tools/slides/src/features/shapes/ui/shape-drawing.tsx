import { createSignal, Show } from "solid-js";
import { chosenShape } from "../../../model/chosen-shape.ts";
import { listen } from "../../../model/listen.ts";
import type { DrawnFrame } from "../../../model/object-frame.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { galleryShape, isPath, type ShapeId } from "../../../model/shape-gallery.ts";
import type { Point } from "../../../model/turn-point.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { FrameOutline } from "../../../shared/ui/frame-outline.tsx";
import { draggedFrame, draggedLine, drawnPoint } from "../state.ts";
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
	readonly alt: boolean;
}

function isHeld(event: MouseEvent): Pick<Drag, "shift" | "ctrl" | "alt"> {
	return { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, alt: event.altKey };
}

/** The outline of the shape that is being drawn: a line as it runs once its ends are glued. */
function DrawnShape(props: { id: ShapeId; frame: DrawnFrame; scale: number }) {
	const drawn = () =>
		draggedLine(props.id, props.frame) ?? {
			preset: galleryShape(props.id).preset,
			frame: props.frame,
			rotation: 0,
		};
	return (
		<FrameOutline
			geometry={{ preset: drawn().preset, adjustments: {} }}
			frame={drawn().frame}
			rotation={drawn().rotation}
			scale={props.scale}
		/>
	);
}

/** Runs the command for a drag that ended, or for a click. */
function drawDragged(session: Session, { from, to, isDrag, shift, ctrl, alt }: Drag): void {
	const end = isDrag ? { toX: to.x, toY: to.y, shift, ctrl } : {};
	runCommand(session, "shape.draw", { ...from, ...end, alt });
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
		if (!now?.isDrag) return undefined;
		const [from, to] = [now.from, now.to].map((point) => drawnPoint(props.id, point, now.alt));
		return from && to && draggedFrame(props.id, from, to, now);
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
	const chosen = () => {
		const id = chosenShape();
		return id === null || isPath(id) ? null : id;
	};
	return (
		<Show when={chosen()}>
			{(id) => (
				<DrawingLayer session={props.session} region={props.region} scale={props.scale} id={id()} />
			)}
		</Show>
	);
}
