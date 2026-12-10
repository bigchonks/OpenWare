import { effectCommand, filtered } from "../../model/effect.ts";

/** Centre of each of the 31 bands in Hz: third octaves, 20 Hz to 20 kHz. */
export const BANDS = [
	...[20, 25, 31, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630],
	...[800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000],
];
const BAND_Q = 2 ** (1 / 6) / (2 ** (1 / 3) - 1);
const FLAT = Object.fromEntries(BANDS.map((hz) => [String(hz), 0]));

export const bandName = (hz: number) => (hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`);

function peakSection(hz: number, gain: number, rate: number): number[] {
	const w = (2 * Math.PI * hz) / rate;
	const [a, alpha, cos] = [10 ** (gain / 40), Math.sin(w) / (2 * BAND_Q), Math.cos(w)];
	const section = [1 + alpha * a, -2 * cos, 1 - alpha * a, -2 * cos, 1 - alpha / a];
	return section.map((each) => each / (1 + alpha / a));
}

export const graphicEqCommand = effectCommand({
	id: "effect.graphic-eq",
	name: "Graphic EQ",
	fields: [],
	settings: (typed) => ({
		bands: { ...FLAT, ...(typed.bands as Record<string, number> | undefined) },
	}),
	refusal: ({ bands }) =>
		Object.values(bands as Record<string, number>).every((gain) => Math.abs(gain) <= 20)
			? undefined
			: "Choose band gains from -20 to 20 dB.",
	process: (channels, { bands }, rate) => {
		const gains = bands as Record<string, number>;
		const sections = BANDS.filter((hz) => Number(gains[hz]) !== 0 && hz < rate / 2).map((hz) =>
			peakSection(hz, Number(gains[hz]), rate),
		);
		return channels.map((samples) => sections.reduce(filtered, samples));
	},
});
