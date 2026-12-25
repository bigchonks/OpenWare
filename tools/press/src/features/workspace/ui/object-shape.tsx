import { createUniqueId, type JSX, Show } from "solid-js";
import { dashLengths } from "../../../model/dash-lengths.ts";
import type { Drawing } from "../../../model/drawing.ts";
import { imageUrl } from "../../../model/image-url.ts";
import { shapePath } from "../../../model/shape-path.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { GradientPaint } from "../../../shared/ui/gradient-paint.tsx";
import "./object-shape.css";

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
