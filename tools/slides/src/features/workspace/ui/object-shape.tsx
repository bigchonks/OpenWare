import { createUniqueId, For, type JSX, Show } from "solid-js";
import type { Gradient } from "../../../model/fill.ts";
import type { DrawnLine } from "../../../model/line.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { isOpenPath, pathData } from "../../../model/outline-path.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import type { OutlinePart } from "../../../model/shape-outline.ts";
import { LineEnd } from "../../../shared/ui/line-end.tsx";
import { cssColour } from "../logic/css-colour.ts";
import { strokeStyle } from "../logic/stroke-style.ts";
import { CraftedStroke } from "./crafted-stroke.tsx";
import { ObjectImage } from "./object-image.tsx";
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

/** An arrow and the end of the line it is at. */
interface LineArrowEnd {
	readonly end: "start" | "end";
	readonly arrow: DrawnLine["startArrow"];
}

/** The arrows that a line shows. */
function arrowsOf({ kind, startArrow, endArrow }: DrawnLine): LineArrowEnd[] {
	const ends: LineArrowEnd[] = [
		{ end: "start", arrow: startArrow },
		{ end: "end", arrow: endArrow },
	];
	return ends.filter(({ arrow }) => kind !== "none" && arrow.type !== "none");
}

/** Whether a line takes more than one plain stroke along its path to draw. One with arrows stops short under them. */
function isCrafted(line: DrawnLine): boolean {
	const isPlain = line.compound === "sng" && line.sketch === "lineSketchNone";
	return line.kind !== "none" && (!isPlain || arrowsOf(line).length > 0);
}

/** An object's shape, filled and outlined, and the image it shows, if any. */
export function ObjectShape(props: { object: DrawnObject }) {
	const id = createUniqueId();
	const image = () => props.object.image ?? props.object.fill.image;
	const linePaint = () => paint(props.object.line, `${id}-line`);
	const fillPaint = () => paint(props.object.fill, `${id}-fill`);
	const parts = () => presetOutline({ ...props.object.geometry, ...props.object });
	const partStyle = ({ isFilled, isStroked, brightness }: OutlinePart): JSX.CSSProperties => ({
		// An image has the fill behind it.
		fill: isFilled && image() === null ? fillPaint() : "none",
		filter: brightness === 1 ? "none" : `brightness(${brightness})`,
		...strokeStyle(props.object.line),
		stroke: isStroked && !isCrafted(props.object.line) ? linePaint() : "none",
	});
	const isConnector = () => props.object.kind === "connector";
	const arrows = () => arrowsOf(props.object.line);
	/** The arrow at an end of a part, which only the ends of an open line show. */
	const arrowUrl = (end: LineArrowEnd["end"], { path, isStroked }: OutlinePart) =>
		isStroked && isOpenPath(path) && arrows().some((arrow) => arrow.end === end)
			? `url(#${id}-${end})`
			: undefined;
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
					<ObjectImage object={props.object} path={path()} parts={parts()} paint={fillPaint()} />
				)}
			</Show>
			<For each={arrows()}>
				{({ end, arrow }) => (
					<LineEnd
						id={`${id}-${end}`}
						arrow={arrow}
						lineWidth={props.object.line.width}
						paint={linePaint()}
					/>
				)}
			</For>
			<For each={parts()}>
				{(part) => (
					<>
						<path
							d={pathData(part.path)}
							fill-rule="evenodd"
							marker-start={arrowUrl("start", part)}
							marker-end={arrowUrl("end", part)}
							style={partStyle(part)}
						/>
						<Show when={part.isStroked && isCrafted(props.object.line)}>
							<CraftedStroke path={part.path} line={props.object.line} paint={linePaint()} />
						</Show>
						<Show when={isConnector()}>
							<path class="object-shape__reach" d={pathData(part.path)} />
						</Show>
					</>
				)}
			</For>
		</svg>
	);
}
