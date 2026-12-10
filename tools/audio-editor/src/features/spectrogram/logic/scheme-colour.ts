import type { AudioSpectrogramSettings } from "@openware/tool-sdk/headless";

/** Each scheme's colours from the quietest to the loudest, as red, green and blue from 0 to 255. */
const SCHEMES: Record<string, number[][]> = {
	"color-roseus": [
		[1, 1, 1],
		[31, 26, 79],
		[124, 31, 138],
		[229, 68, 107],
		[251, 154, 58],
		[246, 247, 168],
	],
	"color-classic": [
		[191, 191, 191],
		[76, 153, 255],
		[229, 25, 229],
		[255, 0, 0],
		[255, 255, 255],
	],
	grayscale: [
		[255, 255, 255],
		[0, 0, 0],
	],
	"inverse-grayscale": [
		[0, 0, 0],
		[255, 255, 255],
	],
};

/** The red, green and blue from 0 to 255 that Scheme gives a level of `level` dB: the quietest colour at Range below the Gain, the loudest at the Gain above 0 dB. */
export function schemeColour(
	{ scheme, gain, range }: Pick<AudioSpectrogramSettings, "scheme" | "gain" | "range">,
	level: number,
): number[] {
	const stops = SCHEMES[scheme] ?? [];
	const at = Math.min(1, Math.max(0, (level + gain + range) / range)) * (stops.length - 1);
	const below = Math.max(0, Math.min(Math.floor(at), stops.length - 2));
	const [low = [], high = []] = [stops[below], stops[below + 1]];
	return low.map((value, i) => Math.round(value + ((high[i] ?? value) - value) * (at - below)));
}
