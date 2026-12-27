import { For } from "solid-js";
import type { BorderStroke } from "../../model/border-strokes.ts";

/** The lines and shapes that borders are drawn with, as the paths of a drawing. */
export function StrokePaths(props: { strokes: readonly BorderStroke[] }) {
	return (
		<For each={props.strokes}>
			{(stroke) => (
				<path
					d={stroke.path}
					fill={stroke.isFilled ? stroke.colour : "none"}
					stroke={stroke.isFilled ? "none" : stroke.colour}
					stroke-width={stroke.width}
					stroke-dasharray={stroke.dashes.join(" ")}
				/>
			)}
		</For>
	);
}
