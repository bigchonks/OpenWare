import { For } from "solid-js";
import type { DrawnLine } from "../../../model/line.ts";
import { arrowCover } from "../../../model/line-arrow.ts";
import { isOpenPath, type OutlinePath, pathData } from "../../../model/outline-path.ts";
import { parallelPath } from "../../../model/parallel-path.ts";
import { shortenPath } from "../../../model/shorten-path.ts";
import { sketchPath } from "../../../model/sketch-path.ts";
import { strokeStyle } from "../logic/stroke-style.ts";

/** One of the parallel lines that a line is made of. Lengths are shares of the whole line's width. */
interface Strand {
	/** How far its middle lies from the whole line's, inward or below it. */
	readonly offset: number;
	readonly width: number;
}

const WHOLE: readonly Strand[] = [{ offset: 0, width: 1 }];

/** The parallel lines of each compound type, the outer one first. */
const STRANDS: Readonly<Record<string, readonly Strand[]>> = {
	dbl: [
		{ offset: -1 / 3, width: 1 / 3 },
		{ offset: 1 / 3, width: 1 / 3 },
	],
	thickThin: [
		{ offset: -0.2, width: 0.6 },
		{ offset: 0.4, width: 0.2 },
	],
	thinThick: [
		{ offset: -0.4, width: 0.2 },
		{ offset: 0.2, width: 0.6 },
	],
	tri: [
		{ offset: -5 / 12, width: 1 / 6 },
		{ offset: 0, width: 1 / 3 },
		{ offset: 5 / 12, width: 1 / 6 },
	],
};

/** The stroke of a sketched line, of one that is several parallel lines, or of one that stops short under its arrows. */
export function CraftedStroke(props: { path: OutlinePath; line: DrawnLine; paint: string }) {
	const covered = () => {
		const { startArrow, endArrow, width } = props.line;
		if (!isOpenPath(props.path)) return props.path;
		return shortenPath(props.path, arrowCover(startArrow, width), arrowCover(endArrow, width));
	};
	const path = () => sketchPath(covered(), props.line.sketch);
	return (
		<For each={STRANDS[props.line.compound] ?? WHOLE}>
			{({ offset, width }) => (
				<path
					d={pathData(parallelPath(path(), offset * props.line.width))}
					style={{
						...strokeStyle(props.line),
						fill: "none",
						stroke: props.paint,
						"stroke-width": `${width * props.line.width}px`,
					}}
				/>
			)}
		</For>
	);
}
