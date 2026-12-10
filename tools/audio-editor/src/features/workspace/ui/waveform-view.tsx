import { createEffect, onCleanup, onMount } from "solid-js";
import type { Clip, Track } from "../../../model/project.ts";
import { chosenTool } from "../../../model/tool.ts";
import {
	fullScale,
	isClipped,
	scaledHeight,
	type VerticalScale,
	waveformShows,
} from "../../../model/vertical-scale.ts";
import { enveloped } from "../../../shared/enveloped.ts";
import { columnPeaks } from "../logic/column-peaks.ts";
import "./waveform-view.css";

/** The widest canvas drawn in pixels; a wider clip, zoomed far in, stretches it. */
const MAX_WIDTH = 16384;
/** The theme tokens of the Wave Color instruments, by a track's colour. */
const INSTRUMENTS = [
	"--openware-accent",
	"--openware-success",
	"--openware-warning",
	"--openware-text-muted",
];

/** What drawing a channel needs: the canvas, vertical scale, row centre and half height, and theme colours. */
interface Row {
	context: CanvasRenderingContext2D;
	scale: VerticalScale;
	middle: number;
	half: number;
	colors: string[];
}

/** Fills column `x` of `row` from `low` to `high` where the vertical scale places them, within the row. */
function fill(row: Row, x: number, [low = 0, high = 0]: number[]): void {
	const y = (value: number) =>
		row.middle - Math.max(-1, Math.min(1, scaledHeight(value, row.scale))) * row.half;
	row.context.fillRect(x, y(high), 1, Math.max(1, y(low) - y(high)));
}

/** Lightens column `x` of `row` up to the RMS level of the samples under it, within its peaks. */
function fillRms(row: Row, x: number, samples: Float32Array, [low, high]: number[]): void {
	const columns = row.context.canvas.width;
	const from = Math.floor((x * samples.length) / columns);
	const part = samples.subarray(from, Math.floor(((x + 1) * samples.length) / columns));
	const rms = Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / (part.length || 1));
	row.context.fillStyle = row.colors[2] ?? "";
	row.context.globalAlpha = 0.5;
	fill(row, x, [Math.max(low ?? 0, -rms), Math.min(high ?? 0, rms)]);
	row.context.globalAlpha = 1;
}

/** Draws a channel's samples in `row`, with Show Clipping's clipped columns and Show RMS's level. */
function drawRow(row: Row, samples: Float32Array): void {
	columnPeaks(samples, row.context.canvas.width).forEach((peaks, x) => {
		const clipped = waveformShows.clipping && peaks.some(isClipped);
		row.context.fillStyle = row.colors[clipped ? 1 : 0] ?? "";
		fill(row, x, peaks);
		if (waveformShows.rms) fillRms(row, x, samples, peaks);
	});
}

/** Draws `clip`'s envelope across `row`: a line each side of the centre, at the edges for full level. */
function drawEnvelope(row: Row, clip: Clip): void {
	const columns = row.context.canvas.width;
	const levels = enveloped(
		new Float32Array(columns + 1).fill(1),
		clip,
		clip.start,
		columns / (clip.end - clip.start),
	);
	row.context.strokeStyle = row.colors[3] ?? "";
	for (const side of [-1, 1]) {
		row.context.beginPath();
		for (const [x, level] of levels.entries())
			row.context.lineTo(x, row.middle + side * level * row.half);
		row.context.stroke();
	}
}

function draw(canvas: HTMLCanvasElement, track: Track, clip: Clip): void {
	canvas.width = Math.max(1, Math.min(canvas.clientWidth, MAX_WIDTH));
	canvas.height = Math.max(1, canvas.clientHeight);
	const context = canvas.getContext("2d");
	if (context === null) return;
	const tokens = [
		INSTRUMENTS[track.color] ?? "--openware-accent",
		"--openware-danger",
		"--openware-surface-raised",
		"--openware-text",
	];
	const colors = tokens.map((token) => getComputedStyle(canvas).getPropertyValue(token));
	const half = canvas.height / Math.max(1, track.channels.length) / 2;
	const scale = track.scale ?? fullScale();
	const first = Math.round(clip.start * track.sampleRate);
	const last = Math.round(clip.end * track.sampleRate);
	track.channels.forEach((samples, index) => {
		const row = { context, scale, middle: half * (2 * index + 1), half, colors };
		drawRow(row, enveloped(samples.subarray(first, last), clip, clip.start, track.sampleRate));
		if (chosenTool() === "envelope") drawEnvelope(row, clip);
	});
}

/** A clip's samples drawn against the track's vertical scale, one row per channel. */
export function WaveformView(props: { track: Track; clip: Clip }) {
	let canvas: HTMLCanvasElement | undefined;
	onMount(() => {
		if (canvas === undefined) return;
		const target = canvas;
		const observer = new ResizeObserver(() => draw(target, props.track, props.clip));
		observer.observe(target);
		// Draws again when the samples or the colour change, as after an edit or Wave Color.
		createEffect(() => draw(target, props.track, props.clip));
		onCleanup(() => observer.disconnect());
	});
	return (
		<div class="waveform-view">
			<canvas ref={canvas} class="waveform-view__canvas" />
		</div>
	);
}
