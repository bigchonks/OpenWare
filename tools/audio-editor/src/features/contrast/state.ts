import type { AudioContrastResult } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Args, type Command, command } from "../../model/command.ts";
import { sumOfSquares } from "../../model/levels.ts";
import { isAudio, project, type Track } from "../../model/project.ts";
import { addSaveFormat } from "../../model/session-parts.ts";
import { formatTime } from "../../shared/format-time.ts";

/** A measured stretch: start and end in seconds, average RMS in dB. */
export interface Measurement {
	start: number;
	end: number;
	db: number;
}

interface Report {
	project: string;
	foreground: Measurement | undefined;
	background: Measurement | undefined;
	result: AudioContrastResult;
}

const RULE = "=".repeat(67);

function measurementLines(heading: string, measured: Measurement | undefined): string[] {
	if (measured === undefined) return [heading, "Not measured", ""];
	return [
		heading,
		`Time started = ${formatTime(measured.start)}`,
		`Time ended = ${formatTime(measured.end)}`,
		`Average RMS = ${measured.db.toFixed(1)} dB`,
		"",
	];
}

function contrastReport({ project, foreground, background, result }: Report): string {
	const { difference, passes } = result;
	const results =
		difference === null
			? ["Results", "Measure both the foreground and the background."]
			: [
					"Results",
					`Difference = ${difference.toFixed(1)} Average RMS dB.`,
					`Success Criteria 1.4.7 of WCAG 2.0: ${passes ? "Pass" : "Fail"}`,
				];
	return [
		...[RULE, "WCAG 2.0 Success Criteria 1.4.7 Contrast Results", ""],
		...[`Project = ${project || "Untitled"}`, ""],
		...measurementLines("Foreground", foreground),
		...measurementLines("Background", background),
		...results,
		RULE,
		"",
	].join("\n");
}

const WCAG_DIFFERENCE = 20;

const shown = (db: number | null) => (db === null ? "not measured" : `${db.toFixed(1)} dB`);

function contrastResult(foreground: number | null, background: number | null): AudioContrastResult {
	const difference = foreground === null || background === null ? null : foreground - background;
	const passes = difference === null ? null : difference >= WCAG_DIFFERENCE;
	const verdict =
		difference === null
			? "Measure both the foreground and the background"
			: `Difference ${difference.toFixed(1)} dB Average RMS, WCAG 2 ${passes ? "Pass" : "Fail"}`;
	const message = `Foreground ${shown(foreground)}, Background ${shown(background)}. ${verdict}`;
	return { foreground, background, difference, passes, message };
}

const [contrastOpen, setContrastOpen] = createSignal(false);
const [foreground, setForeground] = createSignal<Measurement>();
const [background, setBackground] = createSignal<Measurement>();

function measuredTracks(): Track[] {
	const audio = project.tracks.filter(isAudio);
	const selected = audio.filter((track) => track.selected);
	return selected.length > 0 ? selected : audio;
}
function meanSquareParts(track: Track, span: [number, number]): [number, number] {
	const count = Math.round((span[1] - span[0]) * track.sampleRate) * track.channels.length;
	const sum = track.channels.reduce(
		(total, _, index) => total + sumOfSquares(track, index, span),
		0,
	);
	return [sum, count];
}
function measure(args: Args): Measurement {
	const start = Number(args.start ?? project.selection.start);
	const end = Number(args.end ?? project.selection.end);
	const tracks = measuredTracks();
	if (tracks.length === 0) throw new Error("Please select an audio track.");
	if (!(end > start)) throw new Error("Start time after end time! Please enter reasonable times.");
	const parts = tracks.map((track) => meanSquareParts(track, [start, end]));
	const [sum, count] = parts.reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
	return { start, end, db: 10 * Math.log10(sum / Math.max(1, count)) };
}
export const result = (): AudioContrastResult =>
	contrastResult(foreground()?.db ?? null, background()?.db ?? null);

const measureCommand = (id: string, name: string, keep: (measured: Measurement) => void) =>
	command(id, name, undefined, (args) => {
		keep(measure(args));
		return result();
	});
export const measureForeground = measureCommand(
	"analyze.contrast-foreground",
	"Measure foreground",
	setForeground,
);
export const measureBackground = measureCommand(
	"analyze.contrast-background",
	"Measure background",
	setBackground,
);
export const resetContrast = command("analyze.contrast-reset", "Reset", undefined, () => {
	setForeground(undefined);
	setBackground(undefined);
});
export const contrastCommands = [measureForeground, measureBackground, resetContrast];
addSaveFormat("contrast", ({ name }) => ({
	name: String(name ?? "contrast.txt"),
	bytes: new TextEncoder().encode(
		contrastReport({
			...{ project: project.name, foreground: foreground(), background: background() },
			result: result(),
		}),
	),
}));

export const contrastItem: Command = { name: "Contrast", run: () => setContrastOpen(true) };
export { background, contrastOpen, foreground, setContrastOpen };
