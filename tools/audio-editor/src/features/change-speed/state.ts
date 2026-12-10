import type { Args } from "../../model/command.ts";
import { resizingCommand } from "../../model/generator.ts";
import { project } from "../../model/project.ts";
import { formatTime } from "../../shared/format-time.ts";

/** The record speeds Standard Vinyl rpm offers, by their options, which read as their keys, with n/a for none. */
const RPM: Record<string, number> = { "33 1/3": 100 / 3, "45": 45, "78": 78 };
const VINYL: [string, string][] = ["33 1/3", "45", "78", "n/a"].map((rpm) => [rpm, rpm]);
/** Seconds from a length typed as hh:mm:ss.mmm, mm:ss.mmm or seconds. */
const seconds = (length: unknown) =>
	String(length)
		.split(":")
		.reduce((total, part) => total * 60 + Number(part), 0);
/** The speed as a multiple that the settings typed ask for, from the first typed of the multiplier, the percent change and the new length, else from one record speed to another. */
function speedOf(typed: Args, length: number): number {
	if (typed.speedMultiplier !== undefined) return Number(typed.speedMultiplier);
	if (typed.percentChange !== undefined) return 1 + Number(typed.percentChange) / 100;
	if (typed.newLength !== undefined) return length / seconds(typed.newLength);
	const from = RPM[String(typed.standardVinylRpmFrom ?? "33 1/3")] ?? Number.NaN;
	const vinyl = (RPM[String(typed.standardVinylRpmTo)] ?? Number.NaN) / from;
	return Number.isFinite(vinyl) ? vinyl : 1;
}
/** Change Speed and Pitch, which plays the selection faster or slower, like a tape or record, so it gets shorter or longer and its pitch rises or falls with it. */
export const changeSpeedCommand = resizingCommand({
	id: "effect.change-speed",
	name: "Change Speed and Pitch",
	fields: [
		{ arg: "speedMultiplier", label: "Speed Multiplier", min: 0.01, step: 0.001 },
		{
			arg: "percentChange",
			label: "Percent Change",
			min: -99,
			max: 400,
			step: 0.001,
			slider: true,
		},
		{ arg: "standardVinylRpmFrom", label: "Standard Vinyl rpm from", options: VINYL },
		{ arg: "standardVinylRpmTo", label: "Standard Vinyl rpm to", options: VINYL },
		{ arg: "newLength", label: "New Length" },
	],
	linked: [["speedMultiplier", "percentChange", "standardVinylRpmTo", "newLength"]],
	settings: (typed) => {
		const length = project.selection.end - project.selection.start;
		const speed = speedOf(typed, length);
		return {
			speedMultiplier: speed,
			percentChange: (speed - 1) * 100,
			standardVinylRpmFrom: typed.standardVinylRpmFrom ?? "33 1/3",
			standardVinylRpmTo: typed.standardVinylRpmTo ?? "n/a",
			newLength: formatTime(length / speed),
		};
	},
	refusal: (settings) =>
		Number(settings.percentChange) >= -99 && Number(settings.percentChange) <= 400
			? undefined
			: "Choose a Percent Change from -99 to 400.",
	process: (channels, settings) => {
		const speed = Number(settings.speedMultiplier);
		return channels.map((samples) =>
			Float32Array.from({ length: Math.round(samples.length / speed) }, (_, i) => {
				const [at, index] = [i * speed, Math.floor(i * speed)];
				const [here = 0, next = here] = [samples[index], samples[index + 1]];
				return here + (next - here) * (at - index);
			}),
		);
	},
});
