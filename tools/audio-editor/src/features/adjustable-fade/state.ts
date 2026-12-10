import type { Args } from "../../model/command.ts";
import { choiceField, effectCommand, optionValue, sliderField } from "../../model/effect.ts";

const [PERCENT, DB] = ["percent-of-original", "db-gain"];
/** Each Handy Preset by its option: the fade type, mid-fade adjust, unit, start and end it sets. */
const PRESETS: Record<string, [string, number, string, number, number]> = {
	"Linear In": ["fade-up", 0, PERCENT, 0, 100],
	"Linear Out": ["fade-down", 0, PERCENT, 0, 100],
	"Exponential In": ["fade-up", 0, DB, -60, 0],
	"Exponential Out": ["fade-down", 0, DB, -60, 0],
	"Logarithmic In": ["fade-up", 100, PERCENT, 0, 100],
	"Logarithmic Out": ["fade-down", 100, PERCENT, 0, 100],
	"Rounded In": ["fade-up", 50, PERCENT, 0, 100],
	"Rounded Out": ["fade-down", 50, PERCENT, 0, 100],
	"Cosine In": ["fade-up", 30, PERCENT, 0, 100],
	"Cosine Out": ["fade-down", 30, PERCENT, 0, 100],
	"S-Curve In": ["s-curve-up", 0, PERCENT, 0, 100],
	"S-Curve Out": ["s-curve-down", 0, PERCENT, 0, 100],
};
const BY_VALUE = new Map(
	Object.entries(PRESETS).map(([name, preset]) => [optionValue(name), preset]),
);
const PRESET_OPTIONS = Object.keys(PRESETS).map((name): [string, string] => [
	optionValue(name),
	name,
]);
const DEFAULTS = { fadeType: "fade-up", midFadeAdjust: 0, startEndAs: PERCENT, start: 0, end: 100 };
/** The settings a Handy Preset sets, in its order. */
const KEYS = Object.keys(DEFAULTS);
const UNITS = Object.entries({ [PERCENT]: "% of Original", [DB]: "dB Gain" });
/** The gain at `t` of the way through the selection, from 0 to 1: the fade's shape, bent by the mid-fade adjust, between the start and end levels. */
function gainCurve({
	fadeType,
	midFadeAdjust,
	startEndAs,
	start,
	end,
}: Args): (t: number) => number {
	const [type, bend] = [String(fadeType), 2 ** (-Number(midFadeAdjust) / 50)];
	const shape = (t: number) => {
		const u = type.endsWith("down") ? 1 - t : t;
		return (type.startsWith("s-curve") ? (1 - Math.cos(Math.PI * u)) / 2 : u) ** bend;
	};
	const level = (t: number) => Number(start) + (Number(end) - Number(start)) * shape(t);
	return startEndAs === DB ? (t) => 10 ** (level(t) / 20) : (t) => level(t) / 100;
}
/** Adjustable Fade, which fades the selection with a chosen shape between a start and an end level. */
export const adjustableFadeCommand = effectCommand({
	id: "effect.adjustable-fade",
	name: "Adjustable Fade",
	fields: [
		choiceField("fadeType", "Fade Type", ["Fade Up", "Fade Down", "S-Curve Up", "S-Curve Down"]),
		sliderField("midFadeAdjust", "Mid-fade Adjust (%)", [-100, 100, 1]),
		{ arg: "startEndAs", label: "Start/End as", options: UNITS },
		{ arg: "start", label: "Start (or end)", step: 0.1 },
		{ arg: "end", label: "End (or start)", step: 0.1 },
		{
			arg: "handyPresets",
			label: "Handy Presets (override controls)",
			options: [["none", "None Selected"], ...PRESET_OPTIONS],
		},
	],
	settings: (typed) => {
		const values = { ...DEFAULTS, handyPresets: "none", ...typed };
		const preset = BY_VALUE.get(String(values.handyPresets)) ?? [];
		return { ...values, ...Object.fromEntries(preset.map((value, i) => [KEYS[i], value])) };
	},
	process: (channels, settings) => {
		const gain = gainCurve(settings);
		return channels.map((samples) =>
			samples.map((sample, i) => sample * gain(i / Math.max(1, samples.length - 1))),
		);
	},
});
