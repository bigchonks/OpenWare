import { createSignal, For, Show } from "solid-js";
import { frameBetween } from "../../../model/connector-ends.ts";
import { ENDS, type End } from "../../../model/glue.ts";
import { listen } from "../../../model/listen.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { Point } from "../../../model/turn-point.ts";
import { isDrag } from "../../../shared/is-drag.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { FrameOutline } from "../../../shared/ui/frame-outline.tsx";
import { endsOf, endsWith, isGlued, selectedLine } from "../state.ts";
import { ConnectionDots } from "./connection-dots.tsx";
import "./line-ends.css";

/** An end handle that is pressed. */
interface Drag {
	readonly end: End;
	/** Where it was pressed in the window. */
	readonly pressed: Point;
	/** Where the end is on the slide, or null until the pointer goes far enough for a drag. */
	readonly point: Point | null;
}

const NO_DRAG: Omit<Drag, "pressed"> = { end: "start", point: null };

/** The handle at an end of the selected line: filled where the end is glued. */
function EndHandle(props: { end: End; at: Point; isGlued: boolean; scale: number }) {
	return (
		<span
			class="line-ends__handle"
			classList={{ "line-ends__handle--glued": props.isGlued }}
			data-line-end={props.end}
			style={{ left: `${props.at.x * props.scale}px`, top: `${props.at.y * props.scale}px` }}
		/>
	);
}

/** The end whose handle a press falls on, or undefined for any other press. */
function pressedEnd({ button, target }: MouseEvent): End | undefined {
	if (button !== 0 || !(target instanceof Element)) return undefined;
	const name = target.closest<HTMLElement>("[data-line-end]")?.dataset.lineEnd;
	return ENDS.find((end) => end === name);
}

/** An end of a line that is being dragged, and where on the slide it is. */
interface MovedEnd {
	readonly end: End;
	readonly point: Point;
}

/** The handles of a line, and while one is dragged how the line would run, with the connection points it can be glued to. */
function LineHandles(props: { line: DrawnObject; moved: MovedEnd | undefined; scale: number }) {
	const ends = () => {
		const { line, moved } = props;
		return moved === undefined ? endsOf(line) : endsWith(line, moved.end, moved.point);
	};
	const rotation = () => placeOnSlide(props.line).rotation;
	return (
		<>
			<Show when={props.moved}>
				{(moved) => (
					<>
						<FrameOutline
							geometry={props.line.geometry}
							frame={frameBetween(ends(), rotation())}
							rotation={rotation()}
							scale={props.scale}
						/>
						<ConnectionDots point={moved().point} scale={props.scale} />
					</>
				)}
			</Show>
			<For each={ENDS}>
				{(end) => (
					<EndHandle
						end={end}
						at={ends()[end]}
						isGlued={isGlued(props.line, end)}
						scale={props.scale}
					/>
				)}
			</For>
		</>
	);
}

/** The handles at the ends of the selected line, which are dragged to move them, glued to the connection point they are dropped near. */
export function LineEnds(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	let layer!: HTMLDivElement;
	const [drag, setDrag] = createSignal<Drag | null>(null);
	const press = (event: MouseEvent) => {
		const end = pressedEnd(event);
		if (end === undefined) return;
		event.preventDefault();
		// The slide editor would select what is under the pointer.
		event.stopPropagation();
		props.region?.focus({ preventScroll: true });
		setDrag({ end, pressed: { x: event.clientX, y: event.clientY }, point: null });
	};
	const follow = (event: MouseEvent) => {
		const now = drag();
		if (now === null) return;
		const isStill = !isDrag(now.pressed, { x: event.clientX, y: event.clientY });
		if (now.point === null && isStill) return;
		setDrag({ ...now, point: pointOnLayer(event, layer, props.scale) });
	};
	/** The end that is dragged, once the pointer went far enough. */
	const moved = (): MovedEnd | undefined => {
		const { end, point } = drag() ?? NO_DRAG;
		return point === null ? undefined : { end, point };
	};
	const release = (event: MouseEvent) => {
		follow(event);
		const dropped = moved();
		setDrag(null);
		if (dropped === undefined) return;
		runCommand(props.session, "shape.move-end", { end: dropped.end, ...dropped.point });
	};
	listen(() => layer, "mousedown", press);
	listen(() => document, "mousemove", follow);
	listen(() => document, "mouseup", release);
	return (
		<div
			ref={layer}
			class="lines-layer"
			classList={{ "lines-layer--active": moved() !== undefined }}
			aria-hidden="true"
		>
			<Show when={selectedLine()}>
				{(line) => <LineHandles line={line()} moved={moved()} scale={props.scale} />}
			</Show>
		</div>
	);
}
