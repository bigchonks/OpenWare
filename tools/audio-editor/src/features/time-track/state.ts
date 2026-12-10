import { type Args, type Command, command, runOnTrack, trackCommand } from "../../model/command.ts";
import { setDialogFor } from "../../model/effect.ts";
import { pushState } from "../../model/history.ts";
import { newTrack, project, setProject, type Track, warpThrough } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";

/** A new time track's Set Range limits in percent, scale and interpolation. */
const RANGE = { lower: 50, upper: 200, logScale: false, logInterpolation: false };
export const rangeOf = (track: Track) => track.speedRange ?? RANGE;
const timeTrack = () => project.tracks.find((track) => track.points);

/** The speed in percent at `time`: along a line between two points, or a curve with Logarithmic Interpolation, else the nearest point's; 100 with none. */
export function speedAt(track: Track, time: number): number {
	const points = track.points ?? [];
	const next = points.findIndex((point) => point.time > time);
	const a = points[next < 0 ? points.length - 1 : Math.max(0, next - 1)];
	const b = points[next < 0 ? points.length - 1 : next];
	if (!a || !b || a === b) return a?.speed ?? 100;
	const share = (time - a.time) / (b.time - a.time);
	if (rangeOf(track).logInterpolation) return a.speed * (b.speed / a.speed) ** share;
	return a.speed + (b.speed - a.speed) * share;
}

/** `mix`, which starts at `start` on the timeline, played at the time track's speed: each sample moves the timeline on by the speed there. */
function warp(mix: Float32Array[], rate: number, start: number): Float32Array[] {
	const track = timeTrack();
	if (!track?.points?.length) return mix;
	const places: number[] = [];
	const length = mix[0]?.length ?? 0;
	for (let at = 0; at < length; at += speedAt(track, start + at / rate) / 100) places.push(at);
	return mix.map((samples) =>
		Float32Array.from(places, (at) => {
			const [a = 0, b = 0] = samples.subarray(Math.floor(at), Math.floor(at) + 2);
			return a + (b - a) * (at % 1);
		}),
	);
}
warpThrough(warp);

/** Puts a point of `track`'s speed envelope at `time` and `speed`, within the track's range: a new one, or the one numbered `point` moved there. */
function placePoint(track: Track, { time, speed, point }: Args): void {
	if (!track.points) throw new Error(`${track.name} is not a time track.`);
	const { lower, upper } = rangeOf(track);
	const placed = {
		time: Math.max(0, Number(time)),
		speed: Math.min(upper, Math.max(lower, Number(speed))),
	};
	const kept = track.points.filter((_, index) => index !== point);
	const points = [...kept, placed].sort((first, second) => first.time - second.time);
	setProject("tracks", (each) => each.id === track.id, "points", points);
	pushState("Adjusted the speed envelope", "Envelope");
}

/** Changes `track`'s range, scale or interpolation, as one undo step. */
function setRange(track: Track, changes: Partial<typeof RANGE>): void {
	setProject("tracks", (each) => each.id === track.id, "speedRange", {
		...rangeOf(track),
		...changes,
	});
	pushState(`Changed '${track.name}' range and scale`, "Set Range");
}

const notPlaying = () => transport.state !== "Playing";
/** Tracks > Add New > Time Track, at 100 % throughout until it has points; one project holds one at most. */
export const addTimeTrackCommand: Command = {
	...command("tracks.add-time", "Time Track", undefined, () => {
		const track = { ...newTrack("Time Track", project.rate, [], []), points: [] };
		setProject("tracks", (tracks) => [...tracks, track]);
		pushState("Created new time track", "New Track");
	}),
	enabled: () => notPlaying() && timeTrack() === undefined,
};
const speedPointCommand = trackCommand("track.speed-point", "Speed Point", placePoint);
export const commands = [addTimeTrackCommand, speedPointCommand];

/** Places a point on `track`, as dragging its line does. */
export const dragPoint = (track: Track, args: Args) => runOnTrack(speedPointCommand, track, args);

/** The Set Range dialog's speed limits, in percent. */
const rangeDialog = {
	id: "track.set-range",
	name: "Set Range",
	fields: [
		{ arg: "lower", label: "Lower speed limit", min: 10, max: 1000 },
		{ arg: "upper", label: "Upper speed limit", min: 10, max: 1000 },
	],
	process: (channels: Float32Array[]) => channels,
};

/** A time track's Track menu items: Set Range, Linear and Logarithmic scale, and Logarithmic Interpolation. */
export function timeTrackMenu(track: Track): Command[] {
	if (!track.points) return [];
	const choose = (name: string, logScale: boolean) => ({
		...{ name, radio: true, checked: () => rangeOf(track).logScale === logScale },
		run: () => setRange(track, { logScale }),
	});
	const apply = async ({ lower, upper }: Args) =>
		setRange(track, { lower: Number(lower), upper: Math.max(Number(lower), Number(upper)) });
	return [
		{
			name: "Set Range",
			run: () => setDialogFor({ ...rangeDialog, defaults: rangeOf(track), apply }),
		},
		choose("Linear Scale", false),
		choose("Logarithmic Scale", true),
		{
			name: "Logarithmic Interpolation",
			checked: () => rangeOf(track).logInterpolation,
			run: () => setRange(track, { logInterpolation: !rangeOf(track).logInterpolation }),
		},
	];
}
