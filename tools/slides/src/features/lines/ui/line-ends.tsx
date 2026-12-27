import { createSignal, For, Show } from "solid-js";
import { frameBetween } from "../../../model/connector-ends.ts";
import { ENDS, type End } from "../../../model/glue.ts";
import { followHandles } from "../../../model/handle-drag.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { Point } from "../../../model/turn-point.ts";
import { FrameOutline } from "../../../shared/ui/frame-outline.tsx";
import { endsOf, endsWith, isGlued, selectedLine } from "../state.ts";
import { ConnectionDots } from "./connection-dots.tsx";
import "./line-ends.css";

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
function pressedEnd({ target }: MouseEvent): End | undefined {
	if (!(target instanceof Element)) return undefined;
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
	const [layer, setLayer] = createSignal<HTMLElement>();
	const drag = followHandles<End>({
		layer,
		region: () => props.region,
		scale: () => props.scale,
		gripAt: pressedEnd,
		onDrop: (end, point) => runCommand(props.session, "shape.move-end", { end, ...point }),
	});
	/** The end that is dragged, once the pointer went far enough. */
	const moved = (): MovedEnd | undefined => {
		const now = drag();
		return now && { end: now.grip, point: now.point };
	};
	return (
		<div
			ref={setLayer}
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
