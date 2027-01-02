import type { Indent } from "../../../model/indents.ts";
import type { TextColumn } from "../../../model/text-column.ts";
import { RulerMarker } from "../../../shared/ui/ruler-marker.tsx";
import type { Marker } from "../logic/dragged-indent.ts";
import "./indent-marker.css";

/** The outline of each marker, in a box 12 wide and 12 high. */
const OUTLINES: Readonly<Record<Marker, string>> = {
	"first-line": "M1 1h10v5l-5 5-5-5z",
	hanging: "M6 1l5 5v5H1V6z",
	left: "M1 1h10v5H1z",
	right: "M6 1l5 5v5H1V6z",
};

/** The position of a marker as paragraph.drag-indent takes it. */
function positionOf(marker: Marker, { left, right, firstLine }: Indent): number {
	if (marker === "right") return right;
	return marker === "first-line" ? left + firstLine : left;
}

/** A marker of one of the paragraph's indents on the ruler, which `marker` names by where the paragraph starts. */
export function IndentMarker(props: {
	marker: Marker;
	name: string;
	/** Whether its position counts from the right margin. */
	isFromRight: boolean;
	indent: Indent;
	column: TextColumn;
	disabled: boolean;
	/** Shows the marker at a position while it is dragged, or where the paragraph has it for null. */
	onDrag: (position: number | null) => void;
	onDrop: (position: number) => void;
}) {
	return (
		<RulerMarker
			name={props.name}
			class={`indent-marker--${props.marker}`}
			position={positionOf(props.marker, props.indent)}
			isFromRight={props.isFromRight}
			column={props.column}
			disabled={props.disabled}
			onDrag={(place) => props.onDrag(place?.position ?? null)}
			onDrop={({ position }) => props.onDrop(position)}
		>
			<svg viewBox="0 0 12 12" aria-hidden="true">
				<path d={OUTLINES[props.marker]} fill="currentColor" />
			</svg>
		</RulerMarker>
	);
}
