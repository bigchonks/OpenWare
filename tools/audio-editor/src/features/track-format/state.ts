import { createSignal } from "solid-js";
import {
	type Args,
	type Command,
	command,
	enabledWhen,
	type Submenu,
	trackChoices,
	trackCommand,
	trackItem,
} from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { type Clip, newTrack, project, setProject, type Track } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";
import { averaged } from "./logic/averaged.ts";
import { paddedToLongest } from "./logic/padded-to-longest.ts";
import { quantized } from "./logic/quantized.ts";

type Shape = Record<"start" | "end" | "rate" | "channels", number>;
/** Mixes tracks with their gain and pan into `channels` channels from `start` to `end` at `rate`, as export does. */
export type Mixer = (tracks: Track[], shape: Shape) => Float32Array[];
/** The Track menu's Format items: each format and its name. */
const FORMATS = Object.entries({
	pcm16: "16-bit PCM",
	pcm24: "24-bit PCM",
	float32: "32-bit float",
});
/** The Track menu's Rate items, in Hz, and the rates the Resample dialog offers. */
export const RATES = [
	8000, 11025, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000,
];
/** The items of the Track menu's Wave Color and Rate, each a value and its name. */
const COLOR_ITEMS = [1, 2, 3, 4].map((n): [number, string] => [n - 1, `Instrument ${n}`]);
const RATE_ITEMS = RATES.map((rate): [number, string] => [rate, `${rate} Hz`]);
/** The track whose Other rate is being typed, and whether the Resample dialog is open. */
const [askingRate, setAskingRate] = createSignal<Track>();
const [resampling, setResampling] = createSignal(false);
const notPlaying = () => transport.state !== "Playing";
const selectedTracks = () => project.tracks.filter((track) => track.selected);
const isTrack = (track: Track) => (each: Track) => each.id === track.id;
const below = (track: Track) => project.tracks[project.tracks.findIndex(isTrack(track)) + 1];
const isStereo = (track: Track) => track.channels.length === 2;
/** Whether `track` is mono with a mono track below it, which Make Stereo Track joins it with. */
const canJoin = (track: Track) =>
	[track, below(track)].every((each) => each?.channels.length === 1);
/** Where a track's clips lie, which two tracks must share to make one stereo track. */
const spans = (track: Track) => JSON.stringify(track.clips.map(({ start, end }) => [start, end]));
/** Joins a mono track with the mono track below it as its left and right channels. */
function makeStereo(track: Track): void {
	const lower = below(track);
	if (lower === undefined || !canJoin(track)) return;
	if (lower.sampleRate !== track.sampleRate || spans(track) !== spans(lower))
		throw new Error("Make Stereo Track needs two tracks of the same rate whose clips line up.");
	const channels = paddedToLongest([track, lower].map((each) => each.channels[0]));
	setProject("tracks", (tracks) => tracks.filter((each) => each.id !== lower.id));
	setProject("tracks", isTrack(track), { channels });
	pushState(`Made '${track.name}' a stereo track`, "Make Stereo");
}
/** Makes a mono track of each channel of a stereo track, in its place, panned to `pans`. */
function splitStereo(track: Track, pans: number[], name: string): void {
	if (!isStereo(track)) return;
	const clips = () => track.clips.map((clip) => ({ ...clip }));
	const parts = track.channels.map((samples, i) => ({
		...newTrack(track.name, track.sampleRate, [samples], clips()),
		...{ selected: track.selected, gain: track.gain, pan: pans[i] ?? 0, format: track.format },
	}));
	const inPlace = (each: Track) => (each.id === track.id ? parts : [each]);
	setProject("tracks", (tracks) => tracks.flatMap(inPlace));
	pushState(`${name} '${track.name}'`, name);
}
/** Sets how a track stores its samples, rounding them to the steps of a PCM format. */
function setFormat(track: Track, args: Args): void {
	const format = String(args.format);
	const name = FORMATS.find(([each]) => each === format)?.[1];
	if (name === undefined) throw new Error(`${format} is not a sample format.`);
	const channels = track.channels.map((samples) => quantized(samples, format));
	setProject("tracks", isTrack(track), { channels, format: format as Track["format"] });
	pushState(`Changed '${track.name}' to ${name}`, "Format Change");
}
/** Sets a track's rate without resampling, so its clips play longer or shorter and lower or higher. */
function setRate(track: Track, args: Args): void {
	const rate = Number(args.rate);
	if (!(rate >= 1)) throw new Error("Choose a sample rate of at least 1 Hz.");
	const ratio = track.sampleRate / rate;
	const scaled = ({ start, end }: Clip) => ({ start: start * ratio, end: end * ratio });
	const clips = track.clips.map((clip) => ({ ...clip, ...scaled(clip) }));
	setProject("tracks", isTrack(track), { sampleRate: rate, clips });
	pushState(`Changed '${track.name}' to ${rate} Hz`, "Rate Change");
}
/** Averages the channels of each selected stereo track into one. */
function mixStereoToMono(): void {
	for (const track of selectedTracks().filter(isStereo))
		setProject("tracks", isTrack(track), { channels: [averaged(track.channels)] });
	pushState("Mixed stereo tracks down to mono", "Mix Stereo Down to Mono");
}
/** Resamples the selected tracks to `rate`, keeping their length and pitch, through `mix`. */
function resample(mix: Mixer, rate: number): void {
	if (!(rate >= 1 && rate <= 1e6))
		throw new Error(`Choose a sample rate from 1 to 1000000 Hz, not ${rate}.`);
	for (const track of selectedTracks()) {
		const end = (track.channels[0]?.length ?? 0) / track.sampleRate;
		const whole = { ...track, gain: 0, pan: 0, clips: [{ name: track.name, start: 0, end }] };
		const channels = mix([whole], { start: 0, end, rate, channels: track.channels.length });
		setProject("tracks", isTrack(track), { sampleRate: rate, channels });
	}
	pushState(`Resampled to ${rate} Hz`, "Resample");
}
/** The tracks `chosen`, those heard with their gain and pan, rendered into one new track: named Mix, or after the one track, with one clip across theirs. */
function rendered(mix: Mixer, chosen: Track[]): Track {
	const spans = chosen.flatMap((track) => track.clips);
	const start = Math.min(...spans.map((clip) => clip.start));
	const end = Math.max(...spans.map((clip) => clip.end));
	const heard = chosen.filter((track) => !track.mute);
	const stereo = heard.some((track) => isStereo(track) || track.pan !== 0);
	const channels = mix(heard, { start: 0, end, rate: project.rate, channels: stereo ? 2 : 1 });
	const name = chosen.length > 1 ? "Mix" : String(chosen[0]?.name);
	return newTrack(name, project.rate, channels, [{ name, start, end }]);
}
/** Renders the selected tracks into one new track in place of them, or with `keep` at the end, keeping them. */
function mixAndRender(mix: Mixer, keep: boolean, name: string): void {
	const chosen = selectedTracks();
	if (!chosen.some((track) => track.clips.length > 0)) return;
	const made = { ...rendered(mix, chosen), selected: !keep };
	const first = project.tracks.findIndex((track) => track.selected);
	setProject("tracks", (tracks) => {
		const kept = tracks.filter((track) => keep || !track.selected);
		return keep ? [...kept, made] : [...kept.slice(0, first), made, ...kept.slice(first)];
	});
	pushState(`Rendered ${chosen.length} track(s) into '${made.name}'`, name);
}
/** A command of the Track menu, which changes the project and so waits while it plays. */
const editCommand = (...made: Parameters<typeof trackCommand>) => ({
	...trackCommand(...made),
	enabled: notPlaying,
});
const split = (id: string, name: string, pans: number[]) =>
	editCommand(id, name, (track) => splitStereo(track, pans, name));
const makeStereoCommand = editCommand("track.make-stereo", "Make Stereo Track", makeStereo);
const stereoCommands = [
	split("track.split-stereo", "Split Stereo Track", [-100, 100]),
	split("track.split-stereo-to-mono", "Split Stereo to Mono", [0, 0]),
];
const formatCommand = editCommand("track.format", "Format", setFormat);
export const rateCommand = editCommand("track.rate", "Rate", setRate);
/** Wave Color, which draws a track's waveform in one of the instruments' colours. */
const colorCommand: Command = {
	name: "Wave Color",
	run: ({ track, color }) => setProject("tracks", Number(track), "color", Number(color)),
};
const canMix = () => notPlaying() && selectedTracks().length > 0;
/** Tracks > Resample and Tracks > Mix, whose commands mix through `mix`. */
function mixCommands(mix: Mixer) {
	const render = (id: string, name: string, keep: boolean) =>
		command(id, name, undefined, () => mixAndRender(mix, keep, name));
	return enabledWhen(canMix, [
		command("tracks.resample", "Resample", undefined, ({ rate }) => resample(mix, Number(rate))),
		command("tracks.mix-stereo-to-mono", "Mix Stereo Down to Mono", undefined, mixStereoToMono),
		render("tracks.mix-and-render", "Mix and Render", false),
		render("tracks.mix-and-render-new", "Mix and Render to New Track", true),
	]);
}
/** The commands of the session, which mix through `mix`. */
export const trackFormatCommands = (mix: Mixer): Command[] => [
	...mixCommands(mix),
	...[makeStereoCommand, ...stereoCommands, formatCommand, rateCommand],
];
/** Tracks > Resample, which opens its dialog, and Tracks > Mix. */
export function tracksMenuItems(mix: Mixer): (Command | Submenu)[] {
	const open = { name: "Resample", enabled: canMix, run: () => setResampling(true) };
	return [open, { name: "Mix", items: mixCommands(mix).slice(1) }];
}
/** What the Track menu of `track` adds: Make Stereo Track, the stereo commands, Wave Color, Format and Rate, whose Other asks for a rate. */
export function formatMenu(track: Track): (Command | Submenu)[] {
	const rates = trackChoices(track, rateCommand, ["rate", () => track.sampleRate], RATE_ITEMS);
	const other = { name: "Other", radio: true, checked: () => !RATES.includes(track.sampleRate) };
	return [
		trackItem(track, makeStereoCommand, canJoin),
		...stereoCommands.map((each) => trackItem(track, each, isStereo)),
		trackChoices(track, colorCommand, ["color", () => track.color], COLOR_ITEMS),
		trackChoices(track, formatCommand, ["format", () => track.format], FORMATS),
		{ ...rates, items: [...rates.items, { ...other, run: () => setAskingRate(track) }] },
	];
}
export { askingRate, resampling, setAskingRate, setResampling };
