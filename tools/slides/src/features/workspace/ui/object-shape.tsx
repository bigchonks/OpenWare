import { createUniqueId, For, type JSX, Show } from "solid-js";
import type { Gradient } from "../../../model/fill.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { pathData } from "../../../model/outline-path.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import type { OutlinePart } from "../../../model/shape-outline.ts";
import { cssColour } from "../logic/css-colour.ts";
import { dashArray } from "../logic/dash-array.ts";
import { imageUrl } from "../state.ts";
import { LineEnd } from "./line-end.tsx";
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
	{ gradient, colour }: Pick<DrawnObject["fill"], "gradient" | "colour">,
	id: string,
): string {
	if (gradient !== null) return `url(#${id})`;
	return colour === null ? "none" : cssColour(colour);
}

/** Mirrors a flipped object about its middle, which for one of no width or height is its edge. */
function mirrored({ flipH, flipV, width, height }: DrawnObject): JSX.CSSProperties {
	return {
		transform: `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`,
		"transform-origin": `${width / 2}px ${height / 2}px`,
	};
}

/** An object's shape, filled and outlined, and the image it shows, if any. */
export function ObjectShape(props: { object: DrawnObject }) {
	const id = createUniqueId();
	const image = () => props.object.image ?? props.object.fill.image;
	const linePaint = () => paint(props.object.line, `${id}-line`);
	const parts = () => presetOutline({ ...props.object.geometry, ...props.object });
	const partStyle = ({ isFilled, isStroked, brightness }: OutlinePart): JSX.CSSProperties => ({
		fill: isFilled ? paint(props.object.fill, `${id}-fill`) : "none",
		filter: brightness === 1 ? "none" : `brightness(${brightness})`,
		stroke: isStroked ? linePaint() : "none",
		"stroke-width": `${props.object.line.width}px`,
		"stroke-dasharray": dashArray(props.object.line.dash, props.object.line.width),
	});
	const isConnector = () => props.object.kind === "connector";
	const arrowAt = (end: "start" | "end") => {
		const arrow = end === "start" ? props.object.line.startArrow : props.object.line.endArrow;
		return isConnector() ? arrow : null;
	};
	const arrowUrl = (end: "start" | "end") =>
		arrowAt(end) === null ? undefined : `url(#${id}-${end})`;
	return (
		<svg class="object-shape" aria-hidden="true" style={mirrored(props.object)}>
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
			<For each={["start", "end"] as const}>
				{(end) => (
					<Show when={arrowAt(end)}>
						{(arrow) => (
							<LineEnd
								id={`${id}-${end}`}
								arrow={arrow()}
								lineWidth={props.object.line.width}
								paint={linePaint()}
							/>
						)}
					</Show>
				)}
			</For>
			<For each={parts()}>
				{(part) => (
					<>
						<path
							d={pathData(part.path)}
							fill-rule="evenodd"
							marker-start={arrowUrl("start")}
							marker-end={arrowUrl("end")}
							style={partStyle(part)}
						/>
						<Show when={isConnector()}>
							<path class="object-shape__reach" d={pathData(part.path)} />
						</Show>
					</>
				)}
			</For>
		</svg>
	);
}
