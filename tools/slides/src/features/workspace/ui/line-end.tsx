import type { LineArrow } from "../../../model/fill.ts";

/** What each arrow looks like pointing right in a square of 10 units, and where in it the line ends. */
const ARROWS: Readonly<Record<string, { path: string; end: number; isOpen?: boolean }>> = {
	triangle: { path: "M0 0L10 5L0 10Z", end: 10 },
	stealth: { path: "M0 0L10 5L0 10L3 5Z", end: 10 },
	diamond: { path: "M0 5L5 0L10 5L5 10Z", end: 5 },
	oval: { path: "M0 5A5 5 0 1 1 10 5A5 5 0 1 1 0 5Z", end: 5 },
	arrow: { path: "M1 1L9 5L1 9", end: 9, isOpen: true },
};

/** How many times as large as the line is wide an arrow is. */
const SIZES: Readonly<Record<string, number>> = { sm: 2, med: 3, lg: 5 };
const USUAL_SIZE = 3;
/** The width, in points, that the arrows of thinner lines are sized for, as they could not be seen otherwise. */
const LEAST_WIDTH = 2;

/** An arrow that a line of a width in points names by `id` for one of its ends, painted as the line is. */
export function LineEnd(props: { id: string; arrow: LineArrow; lineWidth: number; paint: string }) {
	const drawn = () => ARROWS[props.arrow.type];
	const side = (size: string) =>
		(SIZES[size] ?? USUAL_SIZE) * Math.max(props.lineWidth, LEAST_WIDTH);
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
