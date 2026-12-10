import type { AudioMeasureRmsResult } from "@openware/tool-sdk/headless";
import { command } from "../../model/command.ts";
import { noAudioMessage } from "../../model/effect.ts";
import { sumOfSquares } from "../../model/levels.ts";
import { isAudio, project, type Track } from "../../model/project.ts";

/** The RMS levels of a track's selected audio, named as the message reads them: Mono, or Left, Right and Stereo. */
function trackLevels(track: Track, span: number[]): [string, number][] {
	const count = Math.max(1, Math.round(((span[1] ?? 0) - (span[0] ?? 0)) * track.sampleRate));
	const sums = track.channels.map((_, channel) => sumOfSquares(track, channel, span));
	const db = (sum: number, channels: number) => 10 * Math.log10(sum / (count * channels));
	const [left = 0, right = 0] = sums;
	if (sums.length === 1) return [["Mono", db(left, 1)]];
	return [
		["Left", db(left, 1)],
		["Right", db(right, 1)],
		["Stereo", db(left + right, 2)],
	];
}
/** Measures the RMS level of each channel of the selected audio of every selected track, as the Measure RMS message reads it. */
function measureRms(): AudioMeasureRmsResult {
	const { start, end } = project.selection;
	const selected = project.tracks.filter((track) => track.selected && isAudio(track));
	if (end <= start || selected.length === 0) throw new Error(noAudioMessage("Measure RMS"));
	const levels = selected.flatMap((track) => trackLevels(track, [start, end]));
	const message = levels.map(([name, db]) => `${name} ${db.toFixed(2)} dB`).join(", ");
	return { rms: levels.map(([, db]) => db), message };
}
/** Measure RMS, which has no settings and shows the level of each channel in a message. */
export const measureRmsCommand = command(
	"analyze.measure-rms",
	"Measure RMS",
	undefined,
	measureRms,
);
