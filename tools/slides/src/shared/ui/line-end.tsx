import type { LineArrow } from "../../model/line.ts";
import { arrowSide } from "../../model/line-arrow.ts";

/** What each arrow looks like pointing right in a square of 10 units, and where in it the line ends. */
const ARROWS: Readonly<Record<string, { path: string; end: number; isOpen?: boolean }>> = {
	triangle: { path: "M0 0L10 5L0 10Z", end: 10 },
	stealth: { path: "M0 0L10 5L0 10L3 5Z", end: 10 },
	diamond: { path: "M0 5L5 0L10 5L5 10Z", end: 5 },
	oval: { path: "M0 5A5 5 0 1 1 10 5A5 5 0 1 1 0 5Z", end: 5 },
	arrow: { path: "M1 1L9 5L1 9", end: 9, isOpen: true },
};

/** An arrow that a line of a width in points names by `id` for one of its ends, painted as the line is. */
export function LineEnd(props: { id: string; arrow: LineArrow; lineWidth: number; paint: string }) {
	const drawn = () => ARROWS[props.arrow.type];
	const side = (size: string) => arrowSide(size, props.lineWidth);
	return (
		<marker
			id={props.id}
			viewBox="0 0 10 10"
			refX={drawn()?.end ?? 0}
			refY="5"
			markerUnits="userSpaceOnUse"
			markerWidth={side(props.arrow.length)}
			markerHeight={side(props.arrow.width)}
			preserveAspectRatio="none"
			orient="auto-start-reverse"
		>
			<path
				d={drawn()?.path}
				style={{
					fill: drawn()?.isOpen ? "none" : props.paint,
					stroke: drawn()?.isOpen ? props.paint : "none",
					"stroke-width": "2px",
				}}
			/>
		</marker>
	);
}
