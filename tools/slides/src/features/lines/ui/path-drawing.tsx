import { createSignal, Show } from "solid-js";
import { chosenShape } from "../../../model/chosen-shape.ts";
import { followPress } from "../../../model/follow-press.ts";
import type { PathPoint } from "../../../model/outline-path.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import {
	galleryName,
	galleryShape,
	type PathKind,
	type ShapeId,
} from "../../../model/shape-gallery.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { clickedPath, type PathStep } from "../logic/clicked-path.ts";
import { closesAt } from "../logic/closes-at.ts";
import { scribbledPoints } from "../logic/scribbled-points.ts";
import { MOST_POINTS } from "../state.ts";
import { PathSoFar } from "./path-so-far.tsx";
import "./path-drawing.css";

interface LayerProps {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
	id: ShapeId;
	kind: PathKind;
}

/** The longest time, in milliseconds, and way, in pixels, between the two presses of a double-click. */
const REPEAT_TIME = 300;
const REPEAT_REACH = 16;

/** Makes the test of whether a press is the second one of a double-click, which not every browser tells of a finger's. */
function repeatTest(): (event: MouseEvent) => boolean {
	let last: MouseEvent | null = null;
	return (event) => {
		const before = last;
		last = event;
		if (event.detail > 1) return true;
		if (before === null || event.timeStamp - before.timeStamp > REPEAT_TIME) return false;
		const way = Math.hypot(event.clientX - before.clientX, event.clientY - before.clientY);
		return way <= REPEAT_REACH;
	};
}

/** Runs the command for a path that is done. A single point draws nothing. */
function drawPath(session: Session, id: ShapeId, { points, ends }: PathStep): void {
	if (points.length < 2) return;
	const closed = ends === "closed";
	runCommand(session, "shape.draw-path", { shape: galleryName(id), points, closed });
}

/** The layer over the slide that takes the pointer while a shape drawn from points is chosen. */
function PathLayer(props: LayerProps) {
	const [points, setPoints] = createSignal<readonly PathPoint[]>([]);
	const [pointer, setPointer] = createSignal<PathPoint>([0, 0]);
	const isRepeat = repeatTest();
	let layer!: HTMLDivElement;
	const isScribble = () => props.kind === "scribble";
	const pointAt = (event: MouseEvent): PathPoint => {
		const { x, y } = pointOnLayer(event, layer, props.scale);
		return [x, y];
	};
	const take = (step: PathStep) => {
		const isDone = step.ends !== undefined || step.points.length >= MOST_POINTS;
		setPoints(isDone ? [] : step.points);
		if (isDone) drawPath(props.session, props.id, step);
	};
	const press = (event: MouseEvent) => {
		if (event.button !== 0) return;
		event.preventDefault();
		// The slide editor would select what is under the pointer.
		event.stopPropagation();
		props.region?.focus({ preventScroll: true });
		const at = pointAt(event);
		const click = { at, isRepeat: isRepeat(event), scale: props.scale };
		setPointer(at);
		take(isScribble() ? { points: [at] } : clickedPath(points(), click));
	};
	const follow = (event: MouseEvent) => {
		setPointer(pointAt(event));
		if (isScribble()) take({ points: scribbledPoints(points(), pointer(), props.scale) });
	};
	const release = (event: MouseEvent) => {
		if (!isScribble()) return;
		const isClosed = closesAt(points(), pointAt(event), props.scale);
		take({ points: points(), ends: isClosed ? "closed" : "open" });
	};
	followPress(() => layer, { press, follow, release, cancel: () => setPoints([]) });
	return (
		<div ref={layer} class="path-drawing" aria-hidden="true">
			<Show when={points().length > 0}>
				<PathSoFar kind={props.kind} points={points()} pointer={pointer()} scale={props.scale} />
			</Show>
		</div>
	);
}

/** Draws a Curve, Freeform: Shape or Freeform: Scribble while it is chosen, where the slide is clicked or dragged over. */
export function PathDrawing(props: Pick<LayerProps, "session" | "region" | "scale">) {
	const chosen = () => {
		const id = chosenShape();
		const kind = id === null ? undefined : galleryShape(id).path;
		return id === null || kind === undefined ? undefined : { id, kind };
	};
	return <Show when={chosen()}>{(shape) => <PathLayer {...props} {...shape()} />}</Show>;
}
