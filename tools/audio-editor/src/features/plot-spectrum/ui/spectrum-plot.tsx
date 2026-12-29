import { createMemo, createSignal, For, Show } from "solid-js";
import { noteOf } from "../../../shared/note-of.ts";
import { t } from "../../../text.ts";
import "./spectrum-plot.css";

type Point = [number, number];

const [WIDTH, HEIGHT] = [600, 240];
const GRID = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const PEAK_REACH = 0.02;

function readout([hz, level]: Point): string {
	const { pitch, octave } = noteOf(hz);
	return t("{frequency} Hz ({note}) = {level} dB", {
		frequency: Math.round(hz),
		note: `${pitch}${octave}`,
		level: level.toFixed(1),
	});
}

const Grid = () => (
	<For each={GRID}>
		{(share) => (
			<path
				class="spectrum-plot__grid"
				d={`M${share * WIDTH} 0V${HEIGHT}M0 ${share * HEIGHT}H${WIDTH}`}
			/>
		)}
	</For>
);

function plotScale(points: Point[], log: boolean) {
	const levels = points.map(([, level]) => level).filter(Number.isFinite);
	const frequencies = points.map(([hz]) => hz);
	const [low, high, top] = [
		Math.min(...frequencies),
		Math.max(...frequencies),
		Math.max(...levels),
	];
	const bottom = Math.max(Math.min(...levels), top - 120);
	return {
		across: (hz: number) =>
			log ? Math.log(hz / low) / Math.log(high / low) : (hz - low) / (high - low),
		up: (level: number) => (Math.max(level, bottom) - bottom) / (top - bottom || 1),
	};
}
function readouts(points: Point[], across: (hz: number) => number, share: number): string {
	const distance = ([hz]: Point) => Math.abs(across(hz) - share);
	const nearest = points.reduce((best, point) => (distance(point) < distance(best) ? point : best));
	const near = points.filter((point) => distance(point) < PEAK_REACH);
	const peak = near.reduce((best, point) => (point[1] > best[1] ? point : best), nearest);
	const cursorText = t("Cursor: {reading}", { reading: readout(nearest) });
	const peakText = t("Peak: {reading}", { reading: readout(peak) });
	return `${cursorText}   ${peakText}`;
}

/** Frequency Analysis plot, log when `log`, gridded when `grids`. */
export function SpectrumPlot(props: { points: Point[]; log: boolean; grids: boolean }) {
	const [pointer, setPointer] = createSignal<number>();
	const point = (event: PointerEvent & { currentTarget: SVGSVGElement }) => {
		const box = event.currentTarget.getBoundingClientRect();
		setPointer((event.clientX - box.left) / box.width);
	};
	const scale = createMemo(() => plotScale(props.points, props.log));
	const path = () =>
		props.points
			.map(([hz, level], i) => {
				const { across, up } = scale();
				return `${i ? "L" : "M"}${across(hz) * WIDTH} ${(1 - up(level)) * HEIGHT}`;
			})
			.join(" ");
	return (
		<div class="spectrum-plot">
			<svg
				class="spectrum-plot__drawing"
				viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
				preserveAspectRatio="none"
				aria-hidden="true"
				onPointerDown={point}
				onPointerMove={point}
				onPointerLeave={() => setPointer(undefined)}
			>
				<Show when={props.grids}>
					<Grid />
				</Show>
				<path class="spectrum-plot__line" d={path()} />
			</svg>
			<p class="spectrum-plot__readout">
				<Show
					when={pointer() !== undefined && props.points.length > 0}
					fallback={t("Point at the plot to read it")}
				>
					{readouts(props.points, scale().across, pointer() ?? 0)}
				</Show>
			</p>
		</div>
	);
}
