import { createSignal, For } from "solid-js";
import { listen } from "../../../model/listen.ts";
import { editedText } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { Point } from "../../../model/turn-point.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { handlePoint, placesTurned } from "../state.ts";
import "./rotation-drag.css";

/** A drag of the rotation handle of the object named `name`. */
interface Drag {
	readonly name: string;
	/** Where the backmost selected object's handle is, or null until the pointer moves. */
	readonly point: Point | null;
	readonly snaps: boolean;
}

/** Where a handle is that has not been moved. */
const NO_DROP: Omit<Drag, "name"> = { point: null, snaps: false };

/** The name of the object whose rotation handle a press falls on, or undefined for any other press. */
function pressedHandle({ button, target }: MouseEvent): string | undefined {
	if (button !== 0 || !(target instanceof Element)) return undefined;
	return target.closest<HTMLElement>("[data-rotates]")?.dataset.rotates;
}

/** Where the pointer is on the slide that `layer` covers, in points from its corner. */
function pointOnSlide(event: MouseEvent, layer: HTMLElement, scale: number): Point {
	const corner = layer.getBoundingClientRect();
	return { x: (event.clientX - corner.left) / scale, y: (event.clientY - corner.top) / scale };
}

/** The outlines of the selected objects where the drag would leave them. */
function TurnedPlaces(props: { drag: Drag | null; scale: number }) {
	const places = () => {
		const { point, snaps } = props.drag ?? NO_DROP;
		return point === null ? [] : placesTurned(point, snaps);
	};
	return (
		<For each={places()}>
			{(place) => (
				<div class="rotation-drag__place" style={objectPlace(place, undefined, props.scale)} />
			)}
		</For>
	);
}

/** Runs the command for a handle that was let go of. One that was not moved turns nothing. */
function drop(session: Session, { point, snaps }: Omit<Drag, "name">): void {
	if (point === null) return;
	runCommand(session, "object.rotate-drag", { toX: point.x, toY: point.y, shift: snaps });
}

/** Turns the selected objects while a rotation handle in `region`, the slide editor, is dragged, showing where they will lie. */
export function RotationDrag(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	const [drag, setDrag] = createSignal<Drag | null>(null);
	let layer!: HTMLDivElement;
	const press = (event: MouseEvent) => {
		const name = pressedHandle(event);
		if (name === undefined) return;
		event.preventDefault();
		// Text being edited keeps the focus.
		if (editedText() === null) props.region?.focus({ preventScroll: true });
		setDrag({ name, ...NO_DROP });
	};
	const move = (event: MouseEvent) => {
		const name = drag()?.name;
		if (name === undefined) return;
		const point = handlePoint(name, pointOnSlide(event, layer, props.scale));
		setDrag({ name, point, snaps: event.shiftKey });
	};
	const release = () => {
		const dropped = drag() ?? NO_DROP;
		setDrag(null);
		drop(props.session, dropped);
	};
	listen(() => props.region, "mousedown", press);
	listen(() => document, "mousemove", move);
	listen(() => document, "mouseup", release);
	return (
		<div
			ref={layer}
			class="rotation-drag"
			classList={{ "rotation-drag--active": drag() !== null }}
			aria-hidden="true"
		>
			<TurnedPlaces drag={drag()} scale={props.scale} />
		</div>
	);
}
