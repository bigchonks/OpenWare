import type { JSX } from "solid-js";
import { pointSize } from "../../model/page-scale.ts";
import type { TextColumn } from "../../model/text-column.ts";
import { POINTS_PER_CENTIMETRE } from "../../model/units.ts";
import { t } from "../../text.ts";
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

/** How far above or below a marker the pointer is off the ruler, in pixels. */
const OFF_RULER = 24;

/** Where a marker is dragged to. */
interface MarkerPlace {
	readonly position: number;
	/** Whether the pointer has left the ruler with it. */
	readonly isOff: boolean;
}

interface RulerMarkerProps {
	readonly name: string;
	readonly class: string;
	/** Its position in points from the column's left edge, or from its right one. */
	readonly position: number;
	readonly isFromRight?: boolean;
	readonly column: TextColumn;
	readonly disabled: boolean;
	/** Shows the marker at a place while it is dragged, or where the paragraph has it for null. */
	readonly onDrag: (place: MarkerPlace | null) => void;
	readonly onDrop: (place: MarkerPlace) => void;
	/** Runs on Delete, for a marker that can be taken away. */
	readonly onDelete?: () => void;
	readonly onDoubleClick?: () => void;
	readonly children: JSX.Element;
}

/** What the slider that a marker is tells of itself: its place between the page's left edge and its right one. */
function sliderValues(props: RulerMarkerProps) {
	const { left, pageWidth } = props.column;
	const length = (props.position / POINTS_PER_CENTIMETRE).toFixed(2);
	return {
		"aria-valuemin": Math.round(-left),
		"aria-valuemax": Math.round(pageWidth - left),
		"aria-valuetext": t("ruler.length", { length }),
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
		return snappedPosition(turned(wanted), edges, isFree);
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
		const moved = (event.clientX - hold.x) / pointSize();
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

/** A marker of the ruler, which the pointer drags and the arrow keys move by a quarter of a centimetre. */
export function RulerMarker(props: RulerMarkerProps) {
	const places = markerPlaces(props);
	const dragging = dragHandlers(props, places);
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Delete" && !props.disabled) props.onDelete?.();
		const steps = KEY_STEPS[event.key];
		if (steps === undefined) return;
		event.preventDefault();
		if (props.disabled) return;
		const wanted = places.place() + (steps * POINTS_PER_CENTIMETRE) / 4;
		props.onDrop({ position: places.positionAt(wanted, false), isOff: false });
	};
	return (
		<div
			{...sliderValues(props)}
			{...dragging}
			role="slider"
			tabIndex={0}
			aria-label={props.name}
			aria-orientation="horizontal"
			aria-valuenow={Math.round(places.place())}
			class={`ruler-marker ${props.class}`}
			style={{ left: points(places.place()) }}
			title={props.name}
			onMouseDown={(event) => event.preventDefault()}
			onKeyDown={onKeyDown}
			onDblClick={() => props.onDoubleClick?.()}
		>
			{props.children}
		</div>
	);
}
