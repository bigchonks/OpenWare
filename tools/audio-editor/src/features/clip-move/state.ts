import { type Args, type Command, clipCommand } from "../../model/command.ts";
import { inOneStep, pushState } from "../../model/history.ts";
import { type Clip, isAudio, project, setProject, type Track } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";
import { placeAudio } from "../../shared/place-audio.ts";
import { shiftTrack } from "../../shared/shift-track.ts";
import { timeStretch } from "../../shared/time-stretch.ts";

interface Span {
	start: number;
	end: number;
}

const TOUCH = 1e-9;

/** Start for a clip `length` long moved to `wanted` among `others`, not before 0 s: there if free, else against the clip in the way; undefined if no room. */
function freeStart(
	others: readonly Span[],
	wanted: number,
	length: number,
	direction: number,
): number | undefined {
	let start = Math.max(0, wanted);
	for (let tried = 0; tried <= others.length; tried++) {
		const hit = others.find(
			(clip) => clip.start < start + length - TOUCH && start < clip.end - TOUCH,
		);
		if (hit === undefined) return start;
		start = direction > 0 ? hit.start - length : hit.end;
		if (start < -TOUCH) return undefined;
	}
	return undefined;
}

type Edge = "start" | "end";

const sample = (track: Track, time: number) => Math.round(time * track.sampleRate);
const spanOf = (track: Track, clip: Clip): [number, number] => [
	sample(track, clip.start),
	sample(track, clip.end),
];
const partsOf = (track: Track, clip: Clip) =>
	track.channels.map((samples) => samples.slice(...spanOf(track, clip)));

function update(track: Track, channels: Float32Array[], clips: Clip[]): void {
	const sorted = clips.sort((a, b) => a.start - b.start);
	setProject("tracks", (each) => each.id === track.id, { channels, clips: sorted });
}

const takes = (target: Track | undefined, track: Track): target is Track =>
	target !== undefined &&
	isAudio(target) &&
	target.channels.length === track.channels.length &&
	target.sampleRate === track.sampleRate;

function moveAll(track: Track, by: number): void {
	const first = Math.min(...track.clips.map((clip) => clip.start));
	const shifted = shiftTrack(track, Math.max(by, -first));
	const shift = (shifted.clips[0]?.start ?? first) - first;
	if (shift === 0) return;
	update(track, shifted.channels, shifted.clips);
	pushState(`Moved the clips by ${shift.toFixed(2)} seconds`, "Move Clip");
}

function placeClip(track: Track, clip: Clip, [target, start]: [Track, number]): void {
	const moved = { ...clip, start, end: start + clip.end - clip.start };
	const parts = partsOf(track, clip);
	const rest = track.clips.filter((each) => each !== clip);
	const left = { clear: spanOf(track, clip), parts: [], at: 0 };
	const at = sample(target, start);
	if (target === track) {
		update(track, placeAudio(track.channels, { ...left, parts, at }), [...rest, moved]);
		pushState(`Moved a clip by ${(start - clip.start).toFixed(2)} seconds`, "Move Clip");
		return;
	}
	update(track, placeAudio(track.channels, left), rest);
	update(target, placeAudio(target.channels, { clear: [0, 0], parts, at }), [
		...target.clips,
		moved,
	]);
	pushState("Moved a clip to another track", "Move Clip");
}

/** Moves a clip by `by` seconds onto track `onto`, stopping at clips in the way; `all` moves the track's clips. */
function moveClip(track: Track, clip: Clip, { by, onto, all }: Args): void {
	const seconds = Number(by ?? 0);
	if (all === true) {
		moveAll(track, seconds);
		return;
	}
	const target = onto === undefined ? track : project.tracks[Number(onto)];
	if (!takes(target, track)) return;
	const others = target.clips.filter((each) => each !== clip);
	const start = freeStart(others, clip.start + seconds, clip.end - clip.start, seconds);
	if (start === undefined || (target === track && start === clip.start)) return;
	placeClip(track, clip, [target, start]);
}

function edgeRange(track: Track, clip: Clip, edge: Edge, limit: number): [number, number] {
	const step = 1 / track.sampleRate;
	const before = track.clips.filter((each) => each.end <= clip.start).map((each) => each.end);
	const after = track.clips.filter((each) => each.start >= clip.end).map((each) => each.start);
	if (edge === "start") return [Math.max(0, ...before), clip.end - step];
	return [clip.start + step, Math.min(limit, ...after)];
}

function edgeMove(track: Track, clip: Clip, { edge, to }: Args, limit: number) {
	const side: Edge = edge === "start" ? "start" : "end";
	const [low, high] = edgeRange(track, clip, side, limit);
	const time = Math.min(high, Math.max(low, Number(to)));
	return Number.isFinite(time) && time !== clip[side] ? { side, time } : undefined;
}

function trimClip(track: Track, clip: Clip, args: Args): void {
	const move = edgeMove(track, clip, args, (track.channels[0]?.length ?? 0) / track.sampleRate);
	if (move === undefined) return;
	const trimmed = { ...clip, [move.side]: move.time };
	update(
		track,
		track.channels,
		track.clips.map((each) => (each === clip ? trimmed : each)),
	);
	pushState(`Trimmed the clip's ${move.side} to ${move.time.toFixed(2)} seconds`, "Trim Clip");
}

function stretchClip(track: Track, clip: Clip, args: Args): void {
	const move = edgeMove(track, clip, args, Number.POSITIVE_INFINITY);
	if (move === undefined) return;
	const span = { start: clip.start, end: clip.end, [move.side]: move.time };
	const length = sample(track, span.end) - sample(track, span.start);
	const parts = partsOf(track, clip).map((part) => timeStretch(part, length));
	const speed = ((clip.speed ?? 100) * (clip.end - clip.start)) / (span.end - span.start);
	const placement = { clear: spanOf(track, clip), parts, at: sample(track, span.start) };
	const stretched = { ...clip, ...span, speed };
	const clips = track.clips.map((each) => (each === clip ? stretched : each));
	update(track, placeAudio(track.channels, placement), clips);
	pushState(`Stretched the clip to ${(span.end - span.start).toFixed(2)} seconds`, "Stretch Clip");
}

const stopped = () => transport.state !== "Playing";
export const moveCommand = { ...clipCommand("clip.move", "Move Clip", moveClip), enabled: stopped };
export const trimCommand = { ...clipCommand("clip.trim", "Trim Clip", trimClip), enabled: stopped };
export const stretchCommand = {
	...clipCommand("clip.stretch", "Stretch Clip", stretchClip),
	enabled: stopped,
};

export const commands = [moveCommand, trimCommand, stretchCommand];

/** The clips the selection touches on the selected tracks, each with its track, rightmost first. */
function selectedClips(): [Track, Clip][] {
	const { start, end } = project.selection;
	const touched = (clip: Clip) => clip.start <= end && clip.end >= start;
	return project.tracks
		.filter((track) => track.selected && isAudio(track))
		.flatMap((track) => track.clips.filter(touched).map((clip): [Track, Clip] => [track, clip]))
		.sort(([, a], [, b]) => b.start - a.start);
}

/** Moves the selected clips by `direction` pixels' time, as one undo step. */
function timeShift(direction: number): void {
	const { start, end, width } = project.view;
	const by = (direction * (end - start)) / width;
	const clips = selectedClips();
	if (clips.length === 0) return;
	const ordered = direction > 0 ? clips : clips.reverse();
	inOneStep(`Moved clips by ${by.toFixed(3)} seconds`, "Time Shift", () => {
		for (const [track, clip] of ordered) moveClip(track, clip, { by });
	});
}
/** Extra > Edit's Time Shift Left and Right. */
export const timeShiftCommands: Command[] = [
	{ name: "Time Shift Left", enabled: stopped, run: () => timeShift(-1) },
	{ name: "Time Shift Right", enabled: stopped, run: () => timeShift(1) },
];
