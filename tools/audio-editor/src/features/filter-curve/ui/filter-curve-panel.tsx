import { createSignal, For, Index, Show } from "solid-js";
import type { Args } from "../../../model/command.ts";
import { t } from "../../../text.ts";
import { type CurvePoint, curveGain, pointsOf } from "../state.ts";
import "./filter-curve-panel.css";

const [LOWEST, HIGHEST] = [20, 20000];
const GRID_HZ = [100, 1000, 10000];
const STEPS = 200;

interface Scale {
	top: number;
	bottom: number;
	linear: boolean;
}

const frequencyAt = (x: number, scale: Scale) =>
	scale.linear ? LOWEST + x * (HIGHEST - LOWEST) : LOWEST * (HIGHEST / LOWEST) ** x;
const shareOf = (hz: number, scale: Scale) =>
	scale.linear
		? (hz - LOWEST) / (HIGHEST - LOWEST)
		: Math.log(hz / LOWEST) / Math.log(HIGHEST / LOWEST);
const heightOf = (gain: number, { top, bottom }: Scale) =>
	Math.min(1, Math.max(0, (top - gain) / (top - bottom)));
const within = (share: number) => Math.min(1, Math.max(0, share));

const pointAt = (event: PointerEvent, area: DOMRect, scale: Scale): CurvePoint => ({
	frequency: frequencyAt(within((event.clientX - area.left) / area.width), scale),
	gain: scale.top - within((event.clientY - area.top) / area.height) * (scale.top - scale.bottom),
});

const STEP: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };

function CurvePicture(props: { points: CurvePoint[]; scale: Scale; grid: boolean }) {
	const x = (hz: number) => shareOf(hz, props.scale) * 100;
	const y = (gain: number) => heightOf(gain, props.scale) * 100;
	const path = () =>
		Array.from({ length: STEPS + 1 }, (_, i) => {
			const gain = curveGain(props.points, frequencyAt(i / STEPS, props.scale));
			return `${(i / STEPS) * 100},${y(gain)}`;
		}).join(" ");
	return (
		<svg
			class="filter-curve__picture"
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<Show when={props.grid}>
				<For each={GRID_HZ}>
					{(hz) => <line class="filter-curve__grid" x1={x(hz)} x2={x(hz)} y1={0} y2={100} />}
				</For>
				<line class="filter-curve__grid" x1={0} x2={100} y1={y(0)} y2={y(0)} />
			</Show>
			<polyline class="filter-curve__line" points={path()} />
		</svg>
	);
}

function PointSlider(props: {
	point: CurvePoint;
	scale: Scale;
	onDrag: (event: PointerEvent) => void;
	onNudge: (step: number) => void;
}) {
	return (
		<div
			class="filter-curve__point"
			role="slider"
			tabIndex={0}
			aria-label={t("Point at {frequency} Hz", { frequency: Math.round(props.point.frequency) })}
			aria-valuemin={props.scale.bottom}
			aria-valuemax={props.scale.top}
			aria-valuenow={Math.round(props.point.gain * 10) / 10}
			style={{
				left: `${shareOf(props.point.frequency, props.scale) * 100}%`,
				top: `${heightOf(props.point.gain, props.scale) * 100}%`,
			}}
			onPointerDown={(event) => {
				event.stopPropagation();
				props.onDrag(event);
			}}
			onKeyDown={(event) => STEP[event.key] !== undefined && props.onNudge(STEP[event.key] ?? 0)}
		/>
	);
}

function ScaleSlider(props: {
	label: string;
	range: [number, number];
	value: number;
	onInput: (value: number) => void;
}) {
	return (
		<label class="field">
			{props.label}
			<input
				type="range"
				min={props.range[0]}
				max={props.range[1]}
				value={props.value}
				onInput={(event) => props.onInput(event.currentTarget.valueAsNumber)}
			/>
		</label>
	);
}

function ViewCheck(props: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<label class="filter-curve__check">
			<input
				type="checkbox"
				checked={props.checked}
				onChange={(event) => props.onChange(event.currentTarget.checked)}
			/>
			{props.label}
		</label>
	);
}

function CurveControls(props: {
	scale: Scale;
	grid: boolean;
	rescale: (change: Partial<Scale>) => void;
	onGrid: (shown: boolean) => void;
	onFlatten: () => void;
	onInvert: () => void;
}) {
	return (
		<div class="filter-curve__controls">
			<ScaleSlider
				label={t("+ dB")}
				range={[0, 60]}
				value={props.scale.top}
				onInput={(top) => props.rescale({ top })}
			/>
			<ScaleSlider
				label={t("- dB")}
				range={[-120, -10]}
				value={props.scale.bottom}
				onInput={(bottom) => props.rescale({ bottom })}
			/>
			<ViewCheck
				label={t("Linear Frequency Scale")}
				checked={props.scale.linear}
				onChange={(linear) => props.rescale({ linear })}
			/>
			<ViewCheck label={t("Show grid lines")} checked={props.grid} onChange={props.onGrid} />
			<button type="button" onClick={props.onFlatten}>
				{t("Flatten")}
			</button>
			<button type="button" onClick={props.onInvert}>
				{t("Invert")}
			</button>
		</div>
	);
}

/** Filter Curve EQ gain over 20 Hz to 20 kHz: click adds a point, drag moves it; Flatten, Invert. */
export function FilterCurvePanel(props: { values: () => Args; onChange: (typed: Args) => void }) {
	const [scale, setScale] = createSignal<Scale>({ top: 30, bottom: -100, linear: false });
	const [grid, setGrid] = createSignal(true);
	const points = () => pointsOf(props.values().points);
	const set = (next: CurvePoint[]) => props.onChange({ ...props.values(), points: next });
	const place = (at: number, point: CurvePoint) =>
		set(points().map((each, i) => (i === at ? point : each)));
	const drag = (event: PointerEvent, at: number) => {
		const area = (event.currentTarget as HTMLElement).closest("fieldset")?.getBoundingClientRect();
		if (area === undefined) return;
		const move = (moved: PointerEvent) => place(at, pointAt(moved, area, scale()));
		document.addEventListener("pointermove", move);
		const stop = () => document.removeEventListener("pointermove", move);
		document.addEventListener("pointerup", stop, { once: true });
	};
	const press = (event: PointerEvent) => {
		const area = (event.currentTarget as HTMLElement).getBoundingClientRect();
		set([...points(), pointAt(event, area, scale())]);
		drag(event, points().length - 1);
	};
	const rescale = (change: Partial<Scale>) => setScale({ ...scale(), ...change });
	return (
		<div class="filter-curve">
			<fieldset class="filter-curve__area" aria-label={t("Filter curve")} onPointerDown={press}>
				<CurvePicture points={points()} scale={scale()} grid={grid()} />
				<Index each={points()}>
					{(point, at) => (
						<PointSlider
							point={point()}
							scale={scale()}
							onDrag={(event) => drag(event, at)}
							onNudge={(step) => place(at, { ...point(), gain: point().gain + step })}
						/>
					)}
				</Index>
			</fieldset>
			<CurveControls
				scale={scale()}
				grid={grid()}
				rescale={rescale}
				onGrid={setGrid}
				onFlatten={() => set([])}
				onInvert={() => set(points().map((point) => ({ ...point, gain: -point.gain })))}
			/>
		</div>
	);
}
