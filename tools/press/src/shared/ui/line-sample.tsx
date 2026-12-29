import { For } from "solid-js";
import { borderThickness } from "../../model/border-parts.ts";
import { borderStrokes } from "../../model/border-strokes.ts";
import { type LineStyle, lineValue } from "../../model/box-elements.ts";
import "./line-sample.css";

const INK = "#000000";
/** The size of a sample, which the widest line has room in. */
const [WIDTH, HEIGHT] = [180, 12];

/** A line drawn as it looks, in the colour of the text around it. */
export function LineSample(props: { style: LineStyle }) {
	const strokes = () => {
		const style = lineValue(props.style);
		const lineWidth = 1.5;
		const width = lineWidth * borderThickness(style);
		const look = { colour: INK, colourName: INK, hasShadow: false, isFrame: false };
		const area = { left: 0, top: HEIGHT / 2, width: WIDTH, height: 0 };
		return borderStrokes(area, { top: { style, lineWidth, width, ...look } });
	};
	return (
		<svg
			class="line-sample"
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			preserveAspectRatio="xMinYMid meet"
			aria-hidden="true"
		>
			<For each={strokes()}>
				{(stroke) => (
					<path
						classList={{ "line-sample__lit": stroke.colour !== INK }}
						d={stroke.path}
						stroke-width={stroke.width}
						stroke-dasharray={stroke.dashes.join(" ")}
					/>
				)}
			</For>
		</svg>
	);
}
