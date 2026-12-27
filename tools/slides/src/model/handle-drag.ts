import { createSignal } from "solid-js";
import { isDrag } from "../shared/is-drag.ts";
import { pointOnLayer } from "../shared/point-on-layer.ts";
import { listen } from "./listen.ts";
import type { Point } from "./turn-point.ts";

/** What a layer over the slide does as the pointer presses, drags and lets go of the handles on it. */
interface HandleLayer<Grip> {
	layer(): HTMLElement | undefined;
	/** The slide editor, which gets the focus. */
	region(): HTMLElement | undefined;
	/** Pixels per point. */
	scale(): number;
	/** What a press takes hold of, or undefined where it is not the layer's. */
	gripAt(event: MouseEvent, point: Point): Grip | undefined;
	onDrop(grip: Grip, point: Point, event: MouseEvent): void;
	/** Answers a press that is let go of in place. */
	onClick?(grip: Grip, event: MouseEvent): void;
}

/** A handle that is pressed. */
interface Hold<Grip> {
	readonly grip: Grip;
	/** Where it was pressed in the window. */
	readonly pressed: Point;
	/** Where the pointer is on the slide, or null until it goes far enough for a drag. */
	readonly point: Point | null;
}

function windowPoint(event: MouseEvent): Point {
	return { x: event.clientX, y: event.clientY };
}

function slidePoint(event: MouseEvent, handles: Pick<HandleLayer<unknown>, "layer" | "scale">) {
	const layer = handles.layer();
	return layer === undefined ? { x: 0, y: 0 } : pointOnLayer(event, layer, handles.scale());
}

/** What a press takes hold of, or null when it is not the layer's. */
function pressedHold<Grip>(event: MouseEvent, handles: HandleLayer<Grip>): Hold<Grip> | null {
	if (event.button !== 0) return null;
	const grip = handles.gripAt(event, slidePoint(event, handles));
	return grip === undefined ? null : { grip, pressed: windowPoint(event), point: null };
}

/** A hold once the pointer is where an event says. */
function movedHold<Grip>(
	hold: Hold<Grip>,
	event: MouseEvent,
	handles: HandleLayer<Grip>,
): Hold<Grip> {
	const isDragged = hold.point !== null || isDrag(hold.pressed, windowPoint(event));
	return isDragged ? { ...hold, point: slidePoint(event, handles) } : hold;
}

function letGo<Grip>(hold: Hold<Grip>, event: MouseEvent, handles: HandleLayer<Grip>): void {
	const { grip, point } = movedHold(hold, event, handles);
	if (point === null) handles.onClick?.(grip, event);
	else handles.onDrop(grip, point, event);
}

/** Follows the drags of handles on a layer over the slide. Gives what is being dragged and where on the slide the pointer is, or undefined while nothing is. */
export function followHandles<Grip>(
	handles: HandleLayer<Grip>,
): () => { readonly grip: Grip; readonly point: Point } | undefined {
	const [hold, setHold] = createSignal<Hold<Grip> | null>(null);
	const press = (event: MouseEvent) => {
		const pressed = pressedHold(event, handles);
		if (pressed === null) return;
		event.preventDefault();
		// The slide editor would select what is under the pointer.
		event.stopPropagation();
		handles.region()?.focus({ preventScroll: true });
		setHold(pressed);
	};
	const follow = (event: MouseEvent) => {
		const now = hold();
		if (now !== null) setHold(movedHold(now, event, handles));
	};
	const release = (event: MouseEvent) => {
		const last = hold();
		setHold(null);
		if (last !== null) letGo(last, event, handles);
	};
	listen(handles.layer, "mousedown", press);
	listen(() => document, "mousemove", follow);
	listen(() => document, "mouseup", release);
	return () => {
		const now = hold();
		return now === null || now.point === null ? undefined : { grip: now.grip, point: now.point };
	};
}
