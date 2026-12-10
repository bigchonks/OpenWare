import { effectCommand, filtered, sliderField } from "../../model/effect.ts";

/** The settings a distortion type shapes the samples with, each as a share or a sample size. */
interface Shaping {
	threshold: number;
	drive: number;
	floor: number;
	repeats: number;
}
const clamped = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x));
/** `shape` applied to `x` `times` times over. */
const repeated = (shape: (x: number) => number, x: number, times: number) =>
	Array.from({ length: times }).reduce<number>((y) => shape(y), x);
/** An odd curve that bends to a flat top at full scale, adding odd harmonics. */
const cubic = (x: number) => 1.5 * (clamped(x, 1) - clamped(x, 1) ** 3 / 3);
/** A curve that lifts quieter samples towards full scale. */
const lifted = (x: number) => Math.sign(x) * (1 - (1 - Math.min(Math.abs(x), 1)) ** 2);
/** Samples above `threshold` in size bent smoothly towards full scale, as a soft clipper does. */
const softClipped = (x: number, threshold: number) =>
	Math.abs(x) <= threshold
		? x
		: Math.sign(x) *
			(threshold + (1 - threshold) * Math.tanh((Math.abs(x) - threshold) / (1 - threshold || 1)));
/** Each distortion type, by its value, as the curve it gives a sample with the settings. */
const SHAPES: Record<string, (x: number, s: Shaping) => number> = {
	"hard-clipping": (x, s) => clamped(x, s.threshold),
	"soft-clipping": (x, s) => softClipped(x, s.threshold),
	"soft-overdrive": (x, s) => Math.tanh(x * (1 + 4 * s.drive)),
	"medium-overdrive": (x, s) => Math.tanh(x * (1 + 12 * s.drive)),
	"hard-overdrive": (x, s) => Math.sign(x) * (1 - Math.exp(-Math.abs(x) * (1 + 30 * s.drive))),
	"cubic-curve": (x, s) => repeated(cubic, x * (1 + s.drive), s.repeats),
	"even-harmonics": (x, s) => (x + s.drive * x * x) / (1 + s.drive),
	"expand-and-compress": (x, s) => Math.sign(x) * Math.abs(x) ** (1 / (1 + 3 * s.drive)),
	leveller: (x, s) => (Math.abs(x) < s.floor ? x : repeated(lifted, x, s.repeats)),
	"rectifier-distortion": (x, s) => (x >= 0 ? x : x * (1 - 2 * s.drive)),
	"hard-limiter-1413": (x, s) => x - (x - clamped(x, s.threshold)) * s.drive,
};
/** A type's label as the Distortion dialog reads it, such as Hard Clipping for hard-clipping. */
const typeLabel = (value: string) =>
	value
		.split("-")
		.map((word) => (word === "and" ? word : word.charAt(0).toUpperCase() + word.slice(1)))
		.join(" ") + (value === "cubic-curve" ? " (odd harmonics)" : "");
const dbToGain = (db: unknown) => 10 ** (Number(db) / 20);
/** Distortion, which reshapes every sample with the chosen type's curve, raises the result by the make-up gain towards full scale, and can block the DC offset the curve adds. */
export const distortionCommand = effectCommand({
	id: "effect.distortion",
	name: "Distortion",
	fields: [
		{
			arg: "distortionType",
			label: "Distortion type",
			options: Object.keys(SHAPES).map((value): [string, string] => [value, typeLabel(value)]),
		},
		{ arg: "dcBlockingFilter", label: "DC blocking filter" },
		sliderField("clippingLevel", "Clipping level (dB)", [-100, 0, 0.1]),
		sliderField("drive", "Drive", [0, 100, 1]),
		sliderField("makeUpGain", "Make-up Gain", [0, 100, 1]),
		{ arg: "noiseFloor", label: "Noise Floor (dB)", min: -80, max: -20, step: 1 },
		{ arg: "numberOfRepeats", label: "Number of repeats", min: 0, max: 5, step: 1 },
	],
	defaults: {
		...{ distortionType: "hard-clipping", dcBlockingFilter: false, clippingLevel: -6 },
		...{ drive: 50, makeUpGain: 50, noiseFloor: -70, numberOfRepeats: 1 },
	},
	process: (channels, settings, rate) => {
		const shape = SHAPES[String(settings.distortionType)] ?? SHAPES["hard-clipping"];
		const shaping: Shaping = {
			...{ threshold: dbToGain(settings.clippingLevel), drive: Number(settings.drive) / 100 },
			...{ floor: dbToGain(settings.noiseFloor), repeats: Number(settings.numberOfRepeats) },
		};
		const curve = (x: number) => shape?.(x, shaping) ?? x;
		const top = Math.abs(curve(1)) || 1;
		const makeUp = 1 + (1 / top - 1) * (Number(settings.makeUpGain) / 100);
		const blocker = [1, -1, 0, (2 * Math.PI * 20) / rate - 1, 0];
		return channels.map((samples) => {
			const out = samples.map((x) => curve(x) * makeUp);
			return settings.dcBlockingFilter ? filtered(out, blocker) : out;
		});
	},
});
