import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { followPress } from "../../../model/follow-press.ts";
import { croppedPicture } from "../../../model/object-selection.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { type Point, turnPoint } from "../../../model/turn-point.ts";
import { wholePicture } from "../../../model/whole-picture.ts";
import { handleCursor } from "../../../shared/handle-cursor.ts";
import { isDrag } from "../../../shared/is-drag.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { ObjectImage } from "../../../shared/ui/object-image.tsx";
import { draggedEdges, type HandleSides } from "../logic/dragged-edges.ts";
import { type CropChange, type CropView, cropShown, cropView } from "../state.ts";
import "./crop-layer.css";

/** The crop handles: one on each edge of the frame, and one at each corner. */
const HANDLES: readonly HandleSides[] = [
	{ across: 0, down: -1 },
	{ across: -1, down: 0 },
	{ across: 1, down: 0 },
	{ across: 0, down: 1 },
	{ across: -1, down: -1 },
	{ across: 1, down: -1 },
	{ across: -1, down: 1 },
	{ across: 1, down: 1 },
];

/** What was pressed: a crop handle, or the picture for null, and where in the window and on the slide. */
interface Press {
	readonly sides: HandleSides | null;
	readonly at: Point;
	readonly from: Point;
}

const ORIGIN: Point = { x: 0, y: 0 };

function windowPoint(event: MouseEvent): Point {
	return { x: event.clientX, y: event.clientY };
}

/** What a drag from `press` to a point of the slide does to the crop of a picture. */
function changeOf(object: DrawnObject, press: Press, to: Point, keepsShape: boolean): CropChange {
	const frame = placeOnSlide(object);
	const dragged = { x: to.x - press.from.x, y: to.y - press.from.y };
	// The handles and the image move along the picture's own axes.
	const move = turnPoint(dragged, ORIGIN, -frame.rotation);
	if (press.sides !== null) {
		const edges = draggedEdges({ frame, sides: press.sides, move, keepsShape });
		return { command: "picture.crop", args: edges };
	}
	const { offsetX = 0, offsetY = 0 } = cropShown() ?? {};
	return {
		command: "picture.crop-position",
		args: { offsetX: offsetX + move.x, offsetY: offsetY + move.y },
	};
}

/** The whole picture dimmed, with what the crop leaves of it as it is. */
function CroppedImage(props: { object: DrawnObject; view: CropView; path: string }) {
	const cropped = (): DrawnObject => {
		const { width, height } = props.view.frame;
		return { ...props.object, width, height, crop: props.view.crop };
	};
	const whole = createMemo(() => {
		const { width, height } = props.view.frame;
		return wholePicture({ left: 0, top: 0, width, height }, props.view.crop);
	});
	const uncropped = (): DrawnObject => {
		const { width, height } = whole();
		return { ...props.object, width, height, crop: { left: 0, top: 0, right: 0, bottom: 0 } };
	};
	const flips = () => `scale(${props.object.flipH ? -1 : 1}, ${props.object.flipV ? -1 : 1})`;
	return (
		<svg
			class="crop-layer__image"
			aria-hidden="true"
			viewBox={`0 0 ${props.view.frame.width} ${props.view.frame.height}`}
			preserveAspectRatio="none"
			style={{ transform: flips() }}
		>
			<g transform={`translate(${whole().left} ${whole().top})`}>
				<ObjectImage
					object={uncropped()}
					path={props.path}
					parts={presetOutline({ preset: "rect", adjustments: {}, ...uncropped() })}
					paint="none"
				/>
				<rect class="crop-layer__veil" width={whole().width} height={whole().height} />
			</g>
			<ObjectImage
				object={cropped()}
				path={props.path}
				parts={presetOutline({ ...props.object.geometry, ...props.view.frame })}
				paint="none"
			/>
		</svg>
	);
}

/** A crop handle: a bar on the middle of an edge, or an angle at a corner. */
function CropHandle(props: { sides: HandleSides; index: number; rotation: number }) {
	return (
		<span
			class="crop-layer__handle"
			classList={{
				"crop-layer__handle--left": props.sides.across < 0,
				"crop-layer__handle--right": props.sides.across > 0,
				"crop-layer__handle--top": props.sides.down < 0,
				"crop-layer__handle--bottom": props.sides.down > 0,
			}}
			data-crops={props.index}
			style={{
				left: `${50 + props.sides.across * 50}%`,
				top: `${50 + props.sides.down * 50}%`,
				cursor: handleCursor([props.sides.across, props.sides.down], props.rotation),
			}}
		/>
	);
}

/** The picture in crop mode over the slide, which takes every press on it: on a handle, on the picture, or beside it. */
function Cropping(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
	object: DrawnObject;
}) {
	const [change, setChange] = createSignal<CropChange | null>(null);
	const [layer, setLayer] = createSignal<HTMLElement>();
	let pressed: Press | null = null;
	const view = createMemo(() => cropView(props.object, change()));
	const press = (event: MouseEvent) => {
		const [element, target] = [layer(), event.target as Element];
		// The slide editor would select what is under the pointer.
		event.stopPropagation();
		if (event.button !== 0 || element === undefined) return;
		event.preventDefault();
		props.region?.focus({ preventScroll: true });
		if (target.closest("[data-object]") === null) {
			runCommand(props.session, "picture.crop-mode", { on: false });
			return;
		}
		const handle = target.closest<HTMLElement>("[data-crops]")?.dataset.crops;
		pressed = {
			sides: HANDLES[Number(handle)] ?? null,
			at: windowPoint(event),
			from: pointOnLayer(event, element, props.scale),
		};
	};
	const follow = (event: MouseEvent) => {
		const element = layer();
		if (pressed === null || element === undefined) return;
		const isDragged = change() !== null || isDrag(pressed.at, windowPoint(event));
		const to = pointOnLayer(event, element, props.scale);
		setChange(isDragged ? changeOf(props.object, pressed, to, event.shiftKey) : null);
	};
	const release = (event: MouseEvent) => {
		follow(event);
		const last = change();
		pressed = null;
		setChange(null);
		if (last !== null) runCommand(props.session, last.command, { ...last.args });
	};
	const cancel = () => {
		pressed = null;
		setChange(null);
	};
	followPress(layer, { press, follow, release, cancel });
	// The menu that starts crop mode has the focus, and Escape and Enter end it in the editor.
	onMount(() => props.region?.focus({ preventScroll: true }));
	return (
		<div ref={setLayer} class="crop-layer" aria-hidden="true">
			<div
				class="crop-layer__frame"
				data-object={props.object.name}
				style={objectPlace(view().frame, undefined, props.scale)}
			>
				<Show when={props.object.image}>
					{(path) => <CroppedImage object={props.object} view={view()} path={path()} />}
				</Show>
				<For each={HANDLES}>
					{(sides, index) => (
						<CropHandle sides={sides} index={index()} rotation={view().frame.rotation} />
					)}
				</For>
			</div>
		</div>
	);
}

/**
 * Crop mode over the slide: the whole picture, dimmed outside its crop frame, with handles that move
 * the frame's edges. Dragging the picture moves it inside the frame, and a click beside it ends the mode.
 */
export function CropLayer(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	return (
		<Show when={croppedPicture()}>
			{(object) => (
				<Cropping
					session={props.session}
					region={props.region}
					scale={props.scale}
					object={object()}
				/>
			)}
		</Show>
	);
}
