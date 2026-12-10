import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { audibleSamples, project, type Track } from "./project.ts";

/** What playback is doing, where the play head is while it plays or is paused, in seconds, and the loop. */
interface Transport {
	state: "Stopped" | "Playing" | "Paused";
	position: number;
	/** Whether Enable Looping is on, and the loop region, if there is one. */
	looping: boolean;
	loop: { start: number; end: number } | null;
	/** The Play-at-Speed toolbar's Playback speed, from 0.01 to 3. */
	speed: number;
}

const [transport, setTransport] = createStore<Transport>({
	state: "Stopped",
	position: 0,
	looping: false,
	loop: null,
	speed: 1,
});

/** The region Play repeats: the loop region while looping is on and it is not empty, else null. */
export const loopRegion = () =>
	transport.looping && transport.loop !== null && transport.loop.end > transport.loop.start
		? transport.loop
		: null;

/** What follows the play head as it moves, such as the view keeping it in sight. */
let follower: (position: number) => void = () => undefined;

/** Connects what follows the play head as playback moves it. */
export function connectFollower(follow: (position: number) => void): void {
	follower = follow;
}

/** Moves the play head to `position` while playing, and lets the follower know. */
export function movePlayHead(position: number): void {
	setTransport("position", position);
	follower(position);
}

/** What playback does for features without its code, which it fills in: plays parts in turn, seeks while playing, and scrubs from `from` to `to` at `speed`, backward when `to` is before it, then waits there. */
export const playbackMoves = {
	playParts: (_parts: [number, number][]): void => undefined,
	seekBy: (_seconds: number): void => undefined,
	scrub: (_from: number, _to: number, _speed: number): void => undefined,
};

/** What hears audio as playback passes it, such as the Playback meter: each speaker's audio from `from` to `to`. */
type Listener = (from: number, to: number, sound: Float32Array[]) => void;
const listeners = new Set<Listener>();

/** Connects what hears the audio as playback passes it. */
export function connectListener(listen: Listener): void {
	listeners.add(listen);
}
/** What playback plays, as what listens hears it: its tracks and how far they have been heard. */
let playing: { tracks: Track[]; heard: number } = { tracks: [], heard: 0 };

/** Starts letting what listens hear `tracks`, which playback plays from `from`, with nothing sent yet. */
export function startHearing(from: number, tracks: Track[]): void {
	playing = { tracks, heard: from };
	sent = [];
}
/** The level `track` feeds a speaker at: its gain and pan, whose far side keeps full level. */
const speakerLevel = (track: Track, right: boolean) =>
	10 ** (track.gain / 20) * Math.min(1, 1 + (right ? 1 : -1) * (track.pan / 100));

/** The speakers' audio as `tracks` play from `from` to `to` at the project rate; mono feeds both. */
function speakers(tracks: Track[], [from, to]: [number, number]): Float32Array[] {
	const length = Math.max(0, Math.round((to - from) * project.rate));
	const out = [new Float32Array(length), new Float32Array(length)];
	for (const track of tracks) {
		const channels = track.channels.map((_, channel) => audibleSamples(track, channel, [from, to]));
		const step = track.sampleRate / project.rate;
		out.forEach((speaker, side) => {
			const samples = channels[Math.min(side, channels.length - 1)] ?? new Float32Array();
			const level = speakerLevel(track, side === 1);
			for (let i = 0; i < length; i++)
				speaker[i] = (speaker[i] ?? 0) + (samples[Math.floor(i * step)] ?? 0) * level;
		});
	}
	return out;
}

/** What playback last sent to the playback device: each speaker's peak in dBFS, or nothing for silence. */
let sent: number[] = [];

/** Each speaker's peak in dBFS through the Playback volume, or nothing when all of `sound` is silent. */
function devicePeaks(sound: Float32Array[]): number[] {
	const peaks = sound.map((samples) => {
		const peak = samples.reduce((loudest, sample) => Math.max(loudest, Math.abs(sample)), 0);
		return peak * playbackVolume();
	});
	if (peaks.every((peak) => peak === 0)) return [];
	return peaks.map((peak) => 20 * Math.log10(peak));
}

/** Lets what listens hear what playback has played since they last heard, up to `to`, and sends it to the device. */
export function hearTo(to: number): void {
	const from = playing.heard;
	playing.heard = to;
	const sound = speakers(playing.tracks, [from, to]);
	sent = devicePeaks(sound);
	for (const listen of listeners) listen(from, to, sound);
}

/** The Playback volume, 0 to 1, and the node applying it to playback's output. */
const [playbackVolume, setVolume] = createSignal(1);
let output: GainNode | undefined;

/** Where playback in `context` sends its audio: through the Playback volume to the speakers. */
export function playbackOutput(context: AudioContext): AudioNode {
	if (output?.context !== context) {
		output = new GainNode(context, { gain: playbackVolume() });
		output.connect(context.destination);
	}
	return output;
}
/** Sets the Playback volume, from 0 to 1, which changes what is heard at once but not what exports. */
export function setPlaybackVolume(volume: number): void {
	setVolume(volume);
	if (output) output.gain.value = volume;
}

/** The transport as the session's state gives it, the play head at `cursor` while stopped, and what playing sends to the device. */
export const transportState = (cursor: number) => ({
	...transport,
	state: transport.state.toLowerCase(),
	position: transport.state === "Stopped" ? cursor : transport.position,
	output: transport.state === "Playing" ? [...sent] : [],
	loop: transport.loop && { ...transport.loop },
});

export { playbackVolume, setTransport, transport };
