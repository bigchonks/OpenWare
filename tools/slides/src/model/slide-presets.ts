/** A size of slides that has a name. Its sides are in points, as it lies in landscape. */
interface SlidePreset {
	/** What the catalogs call it. */
	readonly key: string;
	readonly name: string;
	readonly width: number;
	readonly height: number;
	/** What the type of p:sldSz calls it, for one that has a name there. */
	readonly type?: string;
}

/** The sizes that Slides sized for lists before Custom, in its order. */
export const SLIDE_PRESETS = [
	{
		key: "on-screen-4x3",
		name: "On-screen Show (4:3)",
		width: 720,
		height: 540,
		type: "screen4x3",
	},
	{ key: "letter", name: "Letter Paper (8.5x11 in)", width: 720, height: 540, type: "letter" },
	{ key: "ledger", name: "Ledger Paper (11x17 in)", width: 959, height: 719.25, type: "ledger" },
	{ key: "a3", name: "A3 Paper (297x420 mm)", width: 1008, height: 756, type: "A3" },
	{ key: "a4", name: "A4 Paper (210x297 mm)", width: 780, height: 540, type: "A4" },
	{ key: "b4", name: "B4 (ISO) Paper (250x353 mm)", width: 852.5, height: 639.375, type: "B4ISO" },
	{ key: "b5", name: "B5 (ISO) Paper (176x250 mm)", width: 564.5, height: 423.375, type: "B5ISO" },
	{ key: "35mm", name: "35 mm Slides", width: 810, height: 540, type: "35mm" },
	{ key: "overhead", name: "Overhead", width: 720, height: 540, type: "overhead" },
	{ key: "banner", name: "Banner", width: 576, height: 72, type: "banner" },
	{
		key: "on-screen-16x9",
		name: "On-screen Show (16:9)",
		width: 720,
		height: 405,
		type: "screen16x9",
	},
	{
		key: "on-screen-16x10",
		name: "On-screen Show (16:10)",
		width: 720,
		height: 450,
		type: "screen16x10",
	},
	{ key: "widescreen", name: "Widescreen", width: 960, height: 540 },
] as const satisfies readonly SlidePreset[];

export type PresetName = (typeof SLIDE_PRESETS)[number]["name"];

/** How far a side may be off the preset's, in points, as files hold whole units. */
const TOLERANCE = 0.01;

type Sides = Pick<SlidePreset, "width" | "height">;

/** The preset with a name, or undefined for Custom. */
export function presetNamed(name: string): SlidePreset | undefined {
	return SLIDE_PRESETS.find((preset) => preset.name === name);
}

/** Whether slides have the size of a preset, in landscape or portrait. */
export function hasPresetSize({ width, height }: Sides, preset: Sides): boolean {
	const [longer, shorter] = [Math.max(width, height), Math.min(width, height)];
	return (
		Math.abs(longer - preset.width) < TOLERANCE && Math.abs(shorter - preset.height) < TOLERANCE
	);
}

/** The name of the preset whose size slides have: the one that the file's `type` tells, or else the first. Custom when there is none. */
export function presetOf(sides: Sides, type: string | undefined): PresetName | "Custom" {
	const presets: readonly (SlidePreset & { name: PresetName })[] = SLIDE_PRESETS;
	const sized = presets.filter((preset) => hasPresetSize(sides, preset));
	const typed = sized.find((preset) => preset.type === type);
	return (typed ?? sized[0])?.name ?? "Custom";
}
