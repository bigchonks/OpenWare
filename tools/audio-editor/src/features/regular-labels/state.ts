import type { EffectField } from "../../model/effect.ts";
import { labelingCommand } from "../../model/labeling-command.ts";
import { project } from "../../model/project.ts";
import { nextTrackName } from "../../shared/next-track-name.ts";

/** The most labels one run adds. */
const MOST_LABELS = 1000;

type Spacing = { basedOn: string; count: number; interval: number; region: number; fit: boolean };

function intervalStarts(spacing: Spacing, length: number): number[] {
	const { basedOn, count, interval, region, fit } = spacing;
	const room = Math.max(0, length - region);
	const total = basedOn === "label-interval" ? Math.floor(room / interval) + 1 : count;
	if (total > MOST_LABELS) throw new Error(`At most ${MOST_LABELS} labels fit, not ${total}.`);
	const spread = basedOn === "number-of-labels" || (fit && basedOn !== "number-and-interval");
	const step = spread ? room / Math.max(1, total - 1) : interval;
	return Array.from({ length: Math.max(0, total) }, (_, i) => i * step);
}

const choices = (arg: string, label: string, options: string[][]): EffectField =>
	({ arg, label, options }) as EffectField;
const DIGITS = [["none", "None - Text Only"]].concat(
	...["Before", "After"].map((place) =>
		[1, 2, 3].map((n) => [`${n}-${place.toLowerCase()}`, `${n} ${place} Label`]),
	),
);

function numbered(text: string, digits: string, number: number): string {
	if (digits === "none") return text;
	const [count, place] = digits.split("-");
	const padded = String(number).padStart(Number(count), "0");
	return place === "before" ? `${padded}${text}` : `${text}${padded}`;
}

export const regularLabelsCommand = labelingCommand(
	{
		id: "tools.regular-interval-labels",
		name: "Regular Interval Labels",
		fields: [
			choices("createLabelsBasedOn", "Create labels based on", [
				["number-and-interval", "Number and Interval"],
				["number-of-labels", "Number of Labels"],
				["label-interval", "Label Interval"],
			]),
			{ arg: "numberOfLabels", label: "Number of labels", min: 1, step: 1 },
			{ arg: "labelInterval", label: "Label interval (seconds)", min: 0.001, step: 0.001 },
			{
				arg: "lengthOfLabelRegion",
				label: "Length of label region (seconds)",
				min: 0,
				step: 0.001,
			},
			choices("adjustLabelIntervalToFitLength", "Adjust label interval to fit length", [
				["false", "No"],
				["true", "Yes"],
			]),
			{ arg: "labelText", label: "Label text" },
			choices("minimumNumberOfDigitsInLabel", "Minimum number of digits in label", DIGITS),
			{ arg: "beginNumberingFrom", label: "Begin numbering from", step: 1 },
			choices("messageOnCompletion", "Message on completion", [
				["details", "Details"],
				["warnings", "Warnings only"],
				["none", "None"],
			]),
		],
		defaults: {
			...{ createLabelsBasedOn: "number-and-interval", numberOfLabels: 10, labelInterval: 10 },
			...{ lengthOfLabelRegion: 0, adjustLabelIntervalToFitLength: false, labelText: "Label" },
			...{ minimumNumberOfDigitsInLabel: "2-before", beginNumberingFrom: 1 },
			messageOnCompletion: "details",
		},
	},
	(_, [start, end], settings, index) => {
		const region = Number(settings.lengthOfLabelRegion);
		const spacing = {
			...{ basedOn: String(settings.createLabelsBasedOn), count: Number(settings.numberOfLabels) },
			...{ interval: Number(settings.labelInterval), region },
			fit: String(settings.adjustLabelIntervalToFitLength) === "true",
		};
		const first = Number(settings.beginNumberingFrom);
		const text = (i: number) =>
			numbered(
				String(settings.labelText),
				String(settings.minimumNumberOfDigitsInLabel),
				first + i,
			);
		const starts = index > 0 ? [] : intervalStarts(spacing, end - start);
		return starts.map((at, i) => ({ text: text(i), start: start + at, end: start + at + region }));
	},
	{
		track: () =>
			nextTrackName(
				"Labels",
				project.tracks.map((track) => track.name),
			),
		none: "No labels fit in the selection.",
	},
);
