import type { Command } from "../../model/command.ts";
import { type Effect, effectCommand, filtered } from "../../model/effect.ts";

/** The sections of a Butterworth filter of `order` that cuts below `frequency` when `high`, else above it: one per pair of poles, and a first-order one for an odd order. */
function sections(order: number, high: boolean, frequency: number, rate: number): number[][] {
	const w = (2 * Math.PI * Math.min(frequency, rate * 0.49)) / rate;
	const pairs = Array.from({ length: Math.floor(order / 2) }, (_, pair) => {
		const alpha = Math.sin(w) * Math.sin((Math.PI * (2 * pair + 1)) / (2 * order));
		const edge = (1 + (high ? 1 : -1) * Math.cos(w)) / 2;
		const section = [edge, (high ? -2 : 2) * edge, edge, -2 * Math.cos(w), 1 - alpha];
		return section.map((each) => each / (1 + alpha));
	});
	const k = Math.tan(w / 2);
	const first = [high ? 1 : k, high ? -1 : k, 0, k - 1, 0].map((each) => each / (1 + k));
	return order % 2 === 1 ? [...pairs, first] : pairs;
}
/** The Roll-off choices in dB per octave, 6 dB for each order of the filter. */
const ROLL_OFFS = ["6", "12", "24", "36", "48"].map((db): [string, string] => [db, `${db} dB`]);
/** High-Pass Filter, which cuts the frequencies below its cutoff, or Low-Pass Filter, which cuts those above. */
const passFilter = (high: boolean): Effect => ({
	id: high ? "effect.high-pass" : "effect.low-pass",
	name: high ? "High-Pass Filter" : "Low-Pass Filter",
	fields: [
		{ arg: "frequency", label: "Frequency (Hz)", min: 1, step: 0.1 },
		{ arg: "rollOff", label: "Roll-off (dB per octave)", options: ROLL_OFFS },
	],
	defaults: { frequency: 1000, rollOff: "6" },
	process: (channels, settings, rate) => {
		const chain = sections(Number(settings.rollOff) / 6, high, Number(settings.frequency), rate);
		return channels.map((samples) => chain.reduce(filtered, samples));
	},
});
export const commands: Command[] = [true, false].map((high) => effectCommand(passFilter(high)));
