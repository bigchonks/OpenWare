import { ARROW_HEADS, ARROW_SQUARE, ARROW_STROKE } from "../../model/arrow-heads.ts";
import type { LineArrow } from "../../model/line.ts";
import { arrowSide } from "../../model/line-arrow.ts";
import { pathData } from "../../model/outline-path.ts";

/** An arrow that a line of a width in points names by `id` for one of its ends, painted as the line is. */
export function LineEnd(props: { id: string; arrow: LineArrow; lineWidth: number; paint: string }) {
	const drawn = () => ARROW_HEADS[props.arrow.type];
	const side = (size: string) => arrowSide(size, props.lineWidth);
	return (
		<marker
			id={props.id}
			viewBox={`0 0 ${ARROW_SQUARE} ${ARROW_SQUARE}`}
			refX={drawn()?.end ?? 0}
			refY={ARROW_SQUARE / 2}
			markerUnits="userSpaceOnUse"
			markerWidth={side(props.arrow.length)}
			markerHeight={side(props.arrow.width)}
			preserveAspectRatio="none"
			orient="auto-start-reverse"
		>
			<path
				d={pathData(drawn()?.path ?? [])}
				style={{
					fill: drawn()?.isOpen ? "none" : props.paint,
					stroke: drawn()?.isOpen ? props.paint : "none",
					"stroke-width": `${ARROW_STROKE}px`,
				}}
			/>
		</marker>
	);
}
