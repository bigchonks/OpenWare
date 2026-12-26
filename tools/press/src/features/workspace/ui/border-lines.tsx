import { For, Show } from "solid-js";
import type { BorderStroke } from "../../../model/border-strokes.ts";
import { points } from "../../../shared/points.ts";
import "./border-lines.css";

/** Where borders are drawn, in points from what they are placed in. */
interface BorderArea {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The lines at the edges of an area. Their paths are measured from the same corner as the area. */
export function BorderLines(props: { area: BorderArea; strokes: readonly BorderStroke[] }) {
	const box = () => {
		const { left, top, width, height } = props.area;
		return `${left} ${top} ${width} ${height}`;
	};
	const isShown = () => props.strokes.length > 0 && props.area.width > 0 && props.area.height > 0;
	return (
		<Show when={isShown()}>
			<svg
				class="border-lines"
				viewBox={box()}
				preserveAspectRatio="none"
				aria-hidden="true"
				style={{
					left: points(props.area.left),
					top: points(props.area.top),
					width: points(props.area.width),
					height: points(props.area.height),
				}}
			>
				<For each={props.strokes}>
					{(stroke) => (
						<path
							d={stroke.path}
							stroke={stroke.colour}
							stroke-width={stroke.width}
							stroke-dasharray={stroke.dashes.join(" ")}
						/>
					)}
				</For>
			</svg>
		</Show>
	);
}
