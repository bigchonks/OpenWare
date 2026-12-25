import { For, Show } from "solid-js";
import type { Gradient } from "../../model/fill.ts";
import { cssColour } from "../css-colour.ts";

/** A gradient that a fill or a line names by `id`. */
function GradientPaint(props: { id: string; gradient: Gradient }) {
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

/** The gradients of a path, if any: its fill names the first `<id>-fill`, and its line the other `<id>-line`. */
export function PathGradients(props: {
	id: string;
	fill: Gradient | null | undefined;
	line: Gradient | null | undefined;
}) {
	return (
		<>
			<Show when={props.fill}>
				{(gradient) => <GradientPaint id={`${props.id}-fill`} gradient={gradient()} />}
			</Show>
			<Show when={props.line}>
				{(gradient) => <GradientPaint id={`${props.id}-line`} gradient={gradient()} />}
			</Show>
		</>
	);
}
