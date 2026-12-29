import type { JSX } from "solid-js";
import { lengthText, lengthUnit } from "../../model/length-unit.ts";
import { pointSize } from "../../model/page-scale.ts";
import { points } from "../points.ts";
import { snappedPosition } from "../snapped-position.ts";
import "./ruler-marker.css";

/** How many steps to the right each key moves a marker. */
const KEY_STEPS: Readonly<Record<string, number>> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
	Home: Number.NEGATIVE_INFINITY,
	End: Number.POSITIVE_INFINITY,
};

/** How many steps down each key moves a marker of an upright ruler, where they differ. */
const UPRIGHT_STEPS: Readonly<Record<string, number>> = { ...KEY_STEPS, ArrowDown: 1, ArrowUp: -1 };

/** What differs between a ruler across the page and an upright one. */
const ACROSS = { orientation: "horizontal", edge: "left", steps: KEY_STEPS } as const;
const UPRIGHT = { orientation: "vertical", edge: "top", steps: UPRIGHT_STEPS } as const;

/** How far above or below a marker the pointer is off the ruler, in pixels. */
const OFF_RULER = 24;

/** The part of a page that a ruler measures from, in points: across it, or down it for an upright ruler. */
export interface RulerStretch {
	/** How far it starts from the page's edge. */
	readonly left: number;
	readonly width: number;
	/** How long the page is that way. */
	readonly pageWidth: number;
}

/** Where a marker is dragged to. */
interface MarkerPlace {
	readonly position: number;
	/** Whether the pointer has left the ruler with it. */
	readonly isOff: boolean;
}

interface RulerMarkerProps {
	readonly name: string;
	readonly class: string;
	/** Its position in points from where the column starts, or from its right edge. */
	readonly position: number;
	readonly isFromRight?: boolean;
	readonly column: RulerStretch;
	/** Whether it stands on the ruler down the page's left, and so measures from the top. */
	readonly isUpright?: boolean;
	readonly disabled: boolean;
	/** Shows the marker at a place while it is dragged, or where the paragraph has it for null. */
	readonly onDrag: (place: MarkerPlace | null) => void;
	readonly onDrop: (place: MarkerPlace) => void;
	/** Runs on Delete, for a marker that can be taken away. */
	readonly onDelete?: () => void;
	readonly onDoubleClick?: () => void;
	readonly children?: JSX.Element;
}

/** What the slider that a marker is tells of itself: its place between the page's left edge and its right one. */
function sliderValues(props: RulerMarkerProps) {
	const { left, pageWidth } = props.column;
	return {
		"aria-valuemin": Math.round(-left),
		"aria-valuemax": Math.round(pageWidth - left),
		"aria-valuetext": lengthText(props.position),
		"aria-disabled": props.disabled,
	};
}

/** Where a marker stands, from the column's left edge, and which position a place there stands for. */
function markerPlaces(props: RulerMarkerProps) {
	/** Turns a place into the marker's position, or back. */
	const turned = (place: number) => (props.isFromRight ? props.column.width - place : place);
	/** At the page's edge when the position is past it, so that the marker stays in reach. */
	const place = () => {
		const { left, pageWidth } = props.column;
		return Math.min(pageWidth - left, Math.max(-left, turned(props.position)));
	};
	const positionAt = (wanted: number, isFree: boolean) => {
		const { left, pageWidth } = props.column;
		const [one, other] = [turned(-left), turned(pageWidth - left)];
		const edges = { least: Math.min(one, other), most: Math.max(one, other) };
		return snappedPosition(turned(wanted), edges, isFree ? 0 : lengthUnit().snap);
	};
	return { place, positionAt };
}

function isOffRuler(event: PointerEvent & { currentTarget: HTMLElement }): boolean {
	const { top, bottom } = event.currentTarget.getBoundingClientRect();
	return event.clientY < top - OFF_RULER || event.clientY > bottom + OFF_RULER;
}

/** Where the pointer took hold of a marker, and where that stood. */
interface Hold {
	readonly x: number;
	readonly y: number;
	readonly place: number;
}

function hasMoved(event: PointerEvent, from: Hold): boolean {
	return event.clientX !== from.x || event.clientY !== from.y;
}

/** How far the pointer has gone along the ruler since it took hold of a marker, in points. */
function movedAlong(event: PointerEvent, from: Hold, isUpright: boolean | undefined): number {
	const away = isUpright ? event.clientY - from.y : event.clientX - from.x;
	return away / pointSize();
}

/** What the pointer does with a marker: it goes along while the button is held, with Alt without snapping. */
function dragHandlers(props: RulerMarkerProps, places: ReturnType<typeof markerPlaces>) {
	let hold: Hold | undefined;
	let dragged: MarkerPlace | undefined;
	const release = () => {
		hold = undefined;
		dragged = undefined;
		props.onDrag(null);
	};
	const onPointerDown = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		if (event.button !== 0 || props.disabled) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		hold = { x: event.clientX, y: event.clientY, place: places.place() };
	};
	const onPointerMove = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		if (hold === undefined || !hasMoved(event, hold)) return;
		const moved = movedAlong(event, hold, props.isUpright);
		const position = places.positionAt(hold.place + moved, event.altKey);
		dragged = { position, isOff: isOffRuler(event) };
		props.onDrag(dragged);
	};
	const onPointerUp = () => {
		if (dragged !== undefined) props.onDrop(dragged);
		release();
	};
	return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: release };
}

/** What the keys do with a marker: the arrow keys move it, and Delete takes it away where that can be. */
function keyHandler(props: RulerMarkerProps, places: ReturnType<typeof markerPlaces>) {
	return (event: KeyboardEvent) => {
		if (event.key === "Delete" && !props.disabled) props.onDelete?.();
		const { steps: keySteps } = props.isUpright ? UPRIGHT : ACROSS;
		const steps = keySteps[event.key];
		if (steps === undefined) return;
		event.preventDefault();
		if (props.disabled) return;
		const wanted = places.place() + steps * lengthUnit().snap;
		props.onDrop({ position: places.positionAt(wanted, false), isOff: false });
	};
}

/** A marker of the ruler, which the pointer drags and the arrow keys move by a small step of the unit shown. */
export function RulerMarker(props: RulerMarkerProps) {
	const places = markerPlaces(props);
	const dragging = dragHandlers(props, places);
	const axis = () => (props.isUpright ? UPRIGHT : ACROSS);
	return (
		<div
			{...sliderValues(props)}
			{...dragging}
			role="slider"
			tabIndex={0}
			aria-label={props.name}
			aria-orientation={axis().orientation}
			aria-valuenow={Math.round(places.place())}
			class={`ruler-marker ${props.class}`}
			classList={{ "ruler-marker--upright": props.isUpright === true }}
			style={{ [axis().edge]: points(places.place()) }}
			title={props.name}
			onMouseDown={(event) => event.preventDefault()}
			onKeyDown={keyHandler(props, places)}
			onDblClick={() => props.onDoubleClick?.()}
		>
			{props.children}
		</div>
	);
}
