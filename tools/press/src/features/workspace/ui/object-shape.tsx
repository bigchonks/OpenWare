import { createUniqueId, For, type JSX, Show } from "solid-js";
import { dashLengths } from "../../../model/dash-lengths.ts";
import type { Drawing } from "../../../model/drawing.ts";
import type { Gradient } from "../../../model/fill.ts";
import { imageUrl } from "../../../model/image-url.ts";
import { shapePath } from "../../../model/shape-path.ts";
import { cssColour } from "../logic/css-colour.ts";
import "./object-shape.css";

/** A gradient that fills and lines name by `id`. */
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

/** What paints a fill or line: its gradient, its colour or nothing. */
function paint(
	{ gradient, colour }: Pick<Drawing["fill"], "gradient" | "colour">,
	id: string,
): string {
	if (gradient !== null) return `url(#${id})`;
	return colour === null ? "none" : cssColour(colour);
}

function mirrored({ flipH, flipV }: Drawing): string {
	return `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`;
}

/** The dashes of a line as SVG's stroke-dasharray. */
function dashes({ dash, width }: Drawing["line"]): string {
	return dashLengths(dash, width).join(" ") || "none";
}

/** An object's shape, filled and outlined, and the image it shows, if any. */
export function ObjectShape(props: { object: Drawing }) {
	const id = createUniqueId();
	const image = () => props.object.image ?? props.object.fill.image;
	const outline = (): JSX.CSSProperties => ({
		fill: paint(props.object.fill, `${id}-fill`),
		stroke: paint(props.object.line, `${id}-line`),
		"stroke-width": `${props.object.line.width}px`,
		"stroke-dasharray": dashes(props.object.line),
	});
	return (
		<svg
			class="object-shape"
			aria-hidden="true"
			viewBox={`0 0 ${props.object.width} ${props.object.height}`}
			preserveAspectRatio="none"
			style={{ transform: mirrored(props.object) }}
		>
			<Show when={props.object.fill.gradient}>
				{(gradient) => <GradientPaint id={`${id}-fill`} gradient={gradient()} />}
			</Show>
			<Show when={props.object.line.gradient}>
				{(gradient) => <GradientPaint id={`${id}-line`} gradient={gradient()} />}
			</Show>
			<Show when={image()}>
				{(path) => (
					<image
						href={imageUrl(path())}
						width={props.object.width}
						height={props.object.height}
						preserveAspectRatio="none"
					/>
				)}
			</Show>
			<path d={shapePath(props.object)} style={outline()} />
		</svg>
	);
}
