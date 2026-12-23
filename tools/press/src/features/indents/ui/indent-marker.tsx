import type { Indent } from "../../../model/indents.ts";
import { pointSize } from "../../../model/page-scale.ts";
import type { TextColumn } from "../../../model/text-column.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import type { Marker } from "../logic/dragged-indent.ts";
import { snappedPosition } from "../logic/snapped-position.ts";
import { markerName } from "../state.ts";
import "./indent-marker.css";

/** The outline of each marker, in a box 12 wide and 12 high. */
const OUTLINES: Readonly<Record<Marker, string>> = {
	"first-line": "M1 1h10v5l-5 5-5-5z",
	hanging: "M6 1l5 5v5H1V6z",
	left: "M1 1h10v5H1z",
	right: "M6 1l5 5v5H1V6z",
};

/** How many steps to the right each key moves a marker. */
const KEY_STEPS: Readonly<Record<string, number>> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
	Home: Number.NEGATIVE_INFINITY,
	End: Number.POSITIVE_INFINITY,
};

/** The position of a marker as paragraph.drag-indent takes it. */
function positionOf(marker: Marker, { left, right, firstLine }: Indent): number {
	if (marker === "right") return right;
	return marker === "first-line" ? left + firstLine : left;
}

interface IndentMarkerProps {
	readonly marker: Marker;
	readonly indent: Indent;
	readonly column: TextColumn;
	readonly disabled: boolean;
	/** Shows the marker at a position while it is dragged, or where the paragraph has it for null. */
	readonly onDrag: (position: number | null) => void;
	readonly onDrop: (position: number) => void;
}

/** What the slider that a marker is tells of itself: its place between the page's left edge and its right one. */
function sliderValues(props: IndentMarkerProps) {
	const position = positionOf(props.marker, props.indent);
	const { left, pageWidth } = props.column;
	return {
		"aria-valuemin": Math.round(-left),
		"aria-valuemax": Math.round(pageWidth - left),
		"aria-valuetext": t("ruler.length", { length: (position / POINTS_PER_CENTIMETRE).toFixed(2) }),
		"aria-disabled": props.disabled,
	};
}

/** Where a marker stands, from the column's left edge, and which position a place there stands for. */
function markerPlaces(props: IndentMarkerProps) {
	/** Turns a place into the marker's position, or back. */
	const turned = (place: number) => (props.marker === "right" ? props.column.width - place : place);
	/** At the page's edge when the indent is past it, so that the marker stays in reach. */
	const place = () => {
		const { left, pageWidth } = props.column;
		const own = turned(positionOf(props.marker, props.indent));
		return Math.min(pageWidth - left, Math.max(-left, own));
	};
	const positionAt = (wanted: number, isFree: boolean) => {
		const { left, pageWidth } = props.column;
		const [one, other] = [turned(-left), turned(pageWidth - left)];
		const edges = { least: Math.min(one, other), most: Math.max(one, other) };
		return snappedPosition(turned(wanted), edges, isFree);
	};
	return { place, positionAt };
}

/** What the pointer does with a marker: it goes along while the button is held, with Alt without snapping. */
function dragHandlers(props: IndentMarkerProps, places: ReturnType<typeof markerPlaces>) {
	let grabbed: { readonly x: number; readonly place: number } | undefined;
	let position: number | undefined;
	const release = () => {
		grabbed = undefined;
		position = undefined;
		props.onDrag(null);
	};
	const onPointerDown = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		if (event.button !== 0 || props.disabled) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		grabbed = { x: event.clientX, place: places.place() };
	};
	const onPointerMove = (event: PointerEvent) => {
		if (grabbed === undefined || event.clientX === grabbed.x) return;
		const moved = (event.clientX - grabbed.x) / pointSize();
		position = places.positionAt(grabbed.place + moved, event.altKey);
		props.onDrag(position);
	};
	const onPointerUp = () => {
		if (position !== undefined) props.onDrop(position);
		release();
	};
	return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: release };
}

/** A marker of the ruler, which the pointer drags and the arrow keys move by a quarter of a centimetre. */
export function IndentMarker(props: IndentMarkerProps) {
	const places = markerPlaces(props);
	const dragging = dragHandlers(props, places);
	const onKeyDown = (event: KeyboardEvent) => {
		const steps = KEY_STEPS[event.key];
		if (steps === undefined) return;
		event.preventDefault();
		if (props.disabled) return;
		const wanted = places.place() + (steps * POINTS_PER_CENTIMETRE) / 4;
		props.onDrop(places.positionAt(wanted, false));
	};
	return (
		<div
			{...sliderValues(props)}
			{...dragging}
			role="slider"
			tabIndex={0}
			aria-label={markerName(props.marker)}
			aria-orientation="horizontal"
			aria-valuenow={Math.round(places.place())}
			class={`indent-marker indent-marker--${props.marker}`}
			style={{ left: points(places.place()) }}
			title={markerName(props.marker)}
			onMouseDown={(event) => event.preventDefault()}
			onKeyDown={onKeyDown}
		>
			<svg viewBox="0 0 12 12" aria-hidden="true">
				<path d={OUTLINES[props.marker]} fill="currentColor" />
			</svg>
		</div>
	);
}
