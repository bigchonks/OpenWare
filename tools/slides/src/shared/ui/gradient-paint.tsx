import { For, Show } from "solid-js";
import type { Gradient } from "../../model/fill.ts";
import { cssColour } from "../css-colour.ts";

/** A gradient that the fills and lines of an SVG name by `id`. */
export function GradientPaint(props: { id: string; gradient: Gradient }) {
	const stops = () => (
		<For each={props.gradient.stops}>
			{(stop) => <stop offset={stop.position} style={{ "stop-color": cssColour(stop.colour) }} />}
		</For>
	);
	return (
		<Show
			when={props.gradient.angle !== null}
			fallback={
				<radialGradient id={props.id} r="0.71">
					{stops()}
				</radialGradient>
			}
		>
			<linearGradient id={props.id} gradientTransform={`rotate(${props.gradient.angle} 0.5 0.5)`}>
				{stops()}
			</linearGradient>
		</Show>
	);
}
