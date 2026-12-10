import { createStore } from "solid-js/store";
import { project } from "./project.ts";

interface Grid {
	mode: "off" | "nearest" | "prior";
	/** Mode Snap turns on: last chosen, Snap-To Nearest at first. */
	lastMode: "nearest" | "prior";
	to: string;
	timeline: "seconds" | "beats";
	tempo: number;
	upper: number;
	lower: number;
}

const FIRST: Grid = {
	...{ mode: "off", lastMode: "nearest", to: "1/8", timeline: "seconds" },
	...{ tempo: 120, upper: 4, lower: 4 },
};
const [grid, setGrid] = createStore<Grid>({ ...FIRST });

const CLOCK: Record<string, () => number> = {
	seconds: () => 1,
	deciseconds: () => 0.1,
	centiseconds: () => 0.01,
	milliseconds: () => 0.001,
	samples: () => 1 / project.rate,
	"film frames (24 fps)": () => 1 / 24,
	"cd frames (75 fps)": () => 1 / 75,
};
const NOTES = ["1/2", "1/4", "1/8", "1/16", "1/32", "1/64", "1/128"];
export const SNAP_OPTIONS = [
	...["Seconds", "Deciseconds", "Centiseconds", "Milliseconds", "Samples"],
	...["Film frames (24 fps)", "CD frames (75 fps)", "Bar", ...NOTES],
	...NOTES.map((note) => `${note} triplets`),
];

export const beatLength = () => 60 / grid.tempo;

/** Grid spacing in seconds for a Snap to option: bar or note value, or clock unit. */
export function gridStep(to = grid.to): number {
	const note = /^1\/(\d+)( triplets)?$/.exec(to);
	if (to === "bar") return beatLength() * grid.upper;
	if (note === null) return CLOCK[to]?.() ?? 1;
	return ((beatLength() * grid.lower) / Number(note[1])) * (note[2] ? 2 / 3 : 1);
}

/** `time` on the grid while snapping: nearest line, or with Snap-To Prior the one before. */
export function snapped(time: number): number {
	if (grid.mode === "off") return time;
	const steps = time / gridStep();
	return (grid.mode === "prior" ? Math.floor(steps + 1e-9) : Math.round(steps)) * gridStep();
}

/** Grid from session state: view snapping and time format, project tempo and signature. */
export const gridView = () => ({ snap: grid.mode, snapTo: grid.to, timeline: grid.timeline });
export const gridProject = () => ({
	tempo: grid.tempo,
	timeSignature: { upper: grid.upper, lower: grid.lower },
});

export const resetGrid = () => setGrid({ ...FIRST });

export { grid, setGrid };
