import { type Args, type Command, command, enabledWhen } from "../../model/command.ts";
import { audibleTracks, type Clip, project, projectEnd, type Track } from "../../model/project.ts";
import { selectTime } from "../../model/selection.ts";
import { onSessionStart } from "../../model/session-parts.ts";
import {
	hearTo,
	loopRegion,
	movePlayHead,
	playbackMoves,
	playbackOutput,
	setTransport,
	startHearing,
	transport,
} from "../../model/transport.ts";
import { enveloped } from "../../shared/enveloped.ts";

/** How often playback looks where the play head is while playing, in milliseconds. */
const TICK = 20;
/** The least time between two moves of the play head in a browser, in seconds: twenty moves a second follow playback smoothly and leave the browser time to answer the user. */
const MOVE_EVERY = 0.05;
/** Playback while it sounds: its sources, its timer, the clock and timeline times it started from, and the clock time the play head last moved. */
interface Run {
	sources: AudioBufferSourceNode[];
	timer: number | undefined;
	clockStart: number;
	timeStart: number;
	movedAt: number;
}

let audio: AudioContext | undefined;
let run: Run | undefined;
/** Where playback ends, kept while paused, whether it repeats the loop region, the seconds of audio played per second (1, or the Playback speed; below 0 backward), the parts to play after it in turn, as Play Cut Preview does, and whether the play head then waits there until playback stops, as scrubbing does. */
let [playEnd, looped, rate, after, waits] = [0, false, 1, [] as [number, number][], false];
/** Whether playback sounds and runs in real time, as in a browser; a headless session in Node moves its clock only with transport.wait. */
const live = typeof AudioContext === "function";
/** The seconds transport.wait has added to the clock. */
let waited = 0;
const clock = () => (live ? performance.now() / 1000 : 0) + waited;
/** Schedules the part of `clip` between `from` and `to` to sound as playback from `from` reaches it, reversed backward. */
function clipSource(context: AudioContext, track: Track, clip: Clip, span: [number, number]) {
	const [from, to] = span;
	const start = Math.max(clip.start, Math.min(from, to));
	const end = Math.min(clip.end, Math.max(from, to));
	const first = Math.round(start * track.sampleRate);
	const frames = Math.round(end * track.sampleRate) - first;
	if (frames <= 0) return [];
	const buffer = context.createBuffer(track.channels.length, frames, track.sampleRate);
	track.channels.forEach((samples, channel) => {
		const part = enveloped(samples.subarray(first, first + frames), clip, start, track.sampleRate);
		buffer.getChannelData(channel).set(rate < 0 ? part.toReversed() : part);
	});
	const source = new AudioBufferSourceNode(context, { buffer, playbackRate: Math.abs(rate) });
	const gain = new GainNode(context, { gain: 10 ** (track.gain / 20) });
	const pan = new StereoPannerNode(context, { pan: track.pan / 100 });
	source.connect(gain).connect(pan).connect(playbackOutput(context));
	source.start(context.currentTime + (rate < 0 ? from - end : start - from) / Math.abs(rate));
	return [source];
}
/** Schedules the project's audio, or other `tracks`, between the times of `span` to sound from now. */
function sounding(span: [number, number], tracks = audibleTracks()): AudioBufferSourceNode[] {
	audio ??= new AudioContext();
	void audio.resume();
	const context = audio;
	return tracks.flatMap((track) =>
		track.clips.flatMap((clip) => clipSource(context, track, clip, span)),
	);
}

/** Lets playback run on for `seconds`: in real time in a browser, else by moving the clock. */
async function wait({ seconds }: Args): Promise<void> {
	const duration = Number(seconds);
	if (live) return new Promise((resolve) => setTimeout(resolve, duration * 1000));
	waited += duration;
	if (run) tick();
}
/** Where the play head is now. */
function playHead(): number {
	if (run === undefined) return transport.position;
	const at = run.timeStart + (clock() - run.clockStart) * rate;
	return rate < 0 ? Math.max(playEnd, at) : Math.min(playEnd, at);
}
/** Silences the playback and stops its clock, leaving the transport state as it is; gives where the play head stopped. */
function halt(): number {
	const at = playHead();
	clearInterval(run?.timer);
	for (const source of run?.sources ?? []) source.stop();
	run = undefined;
	return at;
}
/** Stops playback; the cursor stays where playback started. A session starts stopped. */
function stop(): void {
	halt();
	waits = false;
	setTransport("state", "Stopped");
}
onSessionStart(stop);
/** Starts the loop region again, as far into it as playback has run past its end. */
function loopAgain(loop: { start: number; end: number }): void {
	const over = (run?.timeStart ?? 0) + (clock() - (run?.clockStart ?? 0)) * rate - playEnd;
	halt();
	playFrom(loop.start + (over % (loop.end - loop.start)));
}
/** Lets what listens hear playback up to `position` and moves the play head there; in a browser, not sooner than `MOVE_EVERY` after its last move. */
function moveOn(position: number): void {
	if (run === undefined || (live && clock() - run.movedAt < MOVE_EVERY)) return;
	run.movedAt = clock();
	hearTo(Math.min(position, playEnd));
	movePlayHead(position);
}
/** Moves the play head on, or at the end, starts the loop region or the next part again, waits there, or stops. */
function tick(): void {
	const position = playHead();
	if (position !== playEnd) {
		moveOn(position);
		return;
	}
	hearTo(playEnd);
	const loop = looped ? loopRegion() : null;
	if (loop !== null) loopAgain(loop);
	else if (after[0]) playParts(after);
	else if (waits) movePlayHead(halt());
	else stop();
}
/** Plays the project's audio, or other `tracks`, from `from` until `playEnd`. */
function playFrom(from: number, tracks = audibleTracks()): void {
	const sources = live ? sounding([from, playEnd], tracks) : [];
	const timer = live ? window.setInterval(tick, TICK) : undefined;
	run = { sources, timer, clockStart: clock(), timeStart: from, movedAt: clock() };
	startHearing(from, tracks);
	setTransport({ state: "Playing", position: from });
}
/** Plays the loop region while looping is on and not `once`, else the selected time, or from the cursor to the project's end, at `speed`; stops while playing or paused. */
export function playAt(speed: number, once = false): void {
	if (transport.state !== "Stopped") {
		stop();
		return;
	}
	const loop = once ? null : loopRegion();
	const { start, end } = loop ?? project.selection;
	[looped, rate, playEnd, after] = [loop !== null, speed, end > start ? end : projectEnd(), []];
	if (playEnd > start) playFrom(start);
}
const playStop = () => playAt(1);
/** Plays `tracks` in place of the project's from `from` to `to`, as an effect's Preview does, then the parts `next` in turn. */
export function playTracks(tracks: Track[], from: number, to: number, ...next: [number, number][]) {
	stop();
	[playEnd, looped, rate, after] = [to, false, 1, next];
	playFrom(from, tracks);
}
/** Plays the project's parts of the timeline in turn, each from its start to its end. */
const playParts = ([[from, to] = [0, 0], ...next]: [number, number][]) =>
	playTracks(audibleTracks(), from, to, ...next);
/** Moves the play head by `seconds` while playing, though not before the start. */
const seekBy = (seconds: number) => playFrom(Math.max(0, halt() + seconds));
/** Scrubs from `from` to `to` at `speed`, backward when `to` is before it, then waits there, playing on. */
function scrub(from: number, to: number, speed: number): void {
	halt();
	[playEnd, looped, rate, after, waits] = [to, false, to < from ? -speed : speed, [], true];
	playFrom(from);
}
Object.assign(playbackMoves, { playParts, seekBy, scrub });
/** Stops playing and puts the cursor at the play head; starts playing while stopped. */
function playStopSetCursor(): void {
	const wasStopped = transport.state === "Stopped";
	const at = playHead();
	playStop();
	if (!wasStopped) selectTime(at, at);
}

/** Pauses playback, or resumes it at the same place. */
function pause(): void {
	if (transport.state === "Paused") playFrom(transport.position);
	else setTransport({ state: "Paused", position: halt() });
}

/** Stops playback and moves the cursor to `time`. */
function skipTo(time: number): void {
	stop();
	selectTime(time, time);
}

const playing = () => transport.state !== "Stopped";
const selectToStart = () => selectTime(0, project.selection.end);
const selectToEnd = () => selectTime(project.selection.start, projectEnd());

/** Play, Pause and Stop, which the Transport toolbar and the Playing submenu run. */
export const play = command("transport.play", "Play/Stop", "Space", playStop);
export const [pauseCommand, stopCommand] = enabledWhen(playing, [
	command("transport.pause", "Pause", "P", pause),
	command("transport.stop", "Stop", undefined, stop),
]) as [Command, Command];

/** The Transport menu's Playing submenu. */
export const playingCommands: Command[] = [
	play,
	command("transport.play-set-cursor", "Play/Stop and Set Cursor", "X", playStopSetCursor),
	command("transport.play-once", "Play Once/Stop", "Shift+Space", playStop),
	pauseCommand,
];

/** Moving the cursor, or selecting, to the project's start and end; the first two end Transport > Cursor to. */
export const skipCommands: Command[] = [
	command("cursor.project-start", "Project Start", "Home", () => skipTo(0)),
	command("cursor.project-end", "Project End", "End", () => skipTo(projectEnd())),
	command("select.to-project-start", "Selection to Start", "Shift+Home", selectToStart),
	command("select.to-project-end", "Selection to End", "Shift+End", selectToEnd),
];

export const commands: Command[] = [
	...playingCommands,
	stopCommand,
	...skipCommands,
	command("transport.wait", "Wait", undefined, wait),
];
