import { For } from "solid-js";
import type { DrawnLine } from "../../../model/line.ts";
import { lineStrands } from "../../../model/line-strands.ts";
import { type OutlinePath, pathData } from "../../../model/outline-path.ts";
import { strokeStyle } from "../logic/stroke-style.ts";

/** The stroke of a sketched line, of one that is several parallel lines, or of one that stops short under its arrows. */
export function CraftedStroke(props: { path: OutlinePath; line: DrawnLine; paint: string }) {
	return (
		<For each={lineStrands(props.path, props.line)}>
			{({ path, width }) => (
				<path
					d={pathData(path)}
					style={{
						...strokeStyle(props.line),
						fill: "none",
						stroke: props.paint,
						"stroke-width": `${width}px`,
					}}
				/>
			)}
		</For>
	);
}
