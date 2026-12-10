import { effectCommand, filtered, shelfSection } from "../../model/effect.ts";

/** The Filter type choices: each value and its label. */
const TYPES = ["Low-shelf", "High-shelf"].map((name): [string, string] => [
	name.toLowerCase(),
	name,
]);
/** Shelf Filter, which raises or lowers everything below its frequency, or above it for a high shelf. */
export const shelfCommand = effectCommand({
	id: "effect.shelf-filter",
	name: "Shelf Filter",
	fields: [
		{ arg: "filterType", label: "Filter type", options: TYPES },
		{ arg: "frequency", label: "Frequency (Hz)", min: 10, max: 10000, slider: true },
		{ arg: "amount", label: "Amount (dB)", min: -72, max: 72, step: 0.1, slider: true },
	],
	defaults: { filterType: "low-shelf", frequency: 1000, amount: -6 },
	process: (channels, { filterType, frequency, amount }, rate) => {
		const high = filterType === "high-shelf";
		const section = shelfSection(high, Number(frequency), Number(amount), rate);
		return channels.map((samples) => filtered(samples, section));
	},
});
