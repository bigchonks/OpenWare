import { createMemo, For, Show } from "solid-js";
import type { Gradient } from "../../model/fill.ts";
import { type GradientArea, type GradientSpan, gradientPieces } from "../../model/gradient-span.ts";
import { pathData } from "../../model/outline-path.ts";
import { cssColour } from "../css-colour.ts";
import { svgMatrix } from "../svg-matrix.ts";

type Units = "userSpaceOnUse" | "objectBoundingBox";

/** The box around what is painted, for a gradient that is placed by that. */
const BOX: GradientArea = { left: 0, top: 0, width: 1, height: 1, isPage: false };

/** A gradient that runs along a line, or in circles. */
function PlainGradient(props: {
	id: string;
	stops: Gradient["stops"];
	span: GradientSpan;
	units: Units;
}) {
	const stops = () => (
		<For each={props.stops}>
			{(stop) => <stop offset={stop.position} style={{ "stop-color": cssColour(stop.colour) }} />}
		</For>
	);
	const placed = () => ({
		id: props.id,
		gradientUnits: props.units,
		gradientTransform: svgMatrix(props.span.matrix),
	});
	const coord = (index: number) => props.span.coords[index] ?? 0;
	return (
		<Show
			when={props.span.coords.length === 4}
			fallback={
				<radialGradient {...placed()} cx={coord(0)} cy={coord(1)} r={coord(5)}>
					{stops()}
				</radialGradient>
			}
		>
			<linearGradient {...placed()} x1={coord(0)} y1={coord(1)} x2={coord(2)} y2={coord(3)}>
				{stops()}
			</linearGradient>
		</Show>
	);
}

/** A gradient that the fills and lines of an SVG name by `id`. It runs over `area`, or else over the box around each path that it paints. */
export function GradientPaint(props: { id: string; gradient: Gradient; area?: GradientArea }) {
	const area = () => props.area ?? BOX;
	const units = (): Units => (props.area === undefined ? "objectBoundingBox" : "userSpaceOnUse");
	const pieces = createMemo(() => gradientPieces(props.gradient, area()));
	/** Where the pattern of several pieces starts, which reaches past the area for parts outside of it. */
	const corner = () => ({ x: area().left - area().width, y: area().top - area().height });
	/** The gradient that is all of the paint, unless several paint a part each. */
	const whole = () => pieces().find(({ path }) => path === null);
	return (
		<Show
			when={whole()}
			fallback={
				<>
					<For each={pieces()}>
						{({ span }, index) => (
							<PlainGradient
								id={`${props.id}-${index()}`}
								stops={props.gradient.stops}
								span={span}
								units="userSpaceOnUse"
							/>
						)}
					</For>
					<pattern
						id={props.id}
						patternUnits={units()}
						patternContentUnits={units()}
						x={corner().x}
						y={corner().y}
						width={3 * area().width}
						height={3 * area().height}
					>
						{/* A pattern draws what it holds from its own corner. */}
						<g transform={`translate(${-corner().x} ${-corner().y})`}>
							<For each={pieces()}>
								{({ path }, index) => (
									<path d={pathData(path ?? [])} fill={`url(#${props.id}-${index()})`} />
								)}
							</For>
						</g>
					</pattern>
				</>
			}
		>
			{(piece) => (
				<PlainGradient
					id={props.id}
					stops={props.gradient.stops}
					span={piece().span}
					units={units()}
				/>
			)}
		</Show>
	);
}
