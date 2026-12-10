import { type Args, command } from "../../model/command.ts";
import {
	choiceField,
	effectCommand,
	effectSettings,
	noAudioMessage,
	playPreview,
	previewLength,
	sliderField,
} from "../../model/effect.ts";
import { pushState } from "../../model/history.ts";
import { audibleMono, isAudio, project, setProject, type Track } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";

function fadesOut(levels: readonly [number, number][], direction: string): boolean[] {
	return levels.map(([start, end], i) => {
		if (direction === "alternating-in-out") return i % 2 === 1;
		if (direction === "automatic" && start !== end) return start > end;
		return i % 2 === 0;
	});
}

function fadeInGain(type: string, curve: number, x: number): number {
	const power = Math.sin((x * Math.PI) / 2);
	if (type === "constant-power-1") return power;
	if (type === "constant-power-2") return Math.sqrt(x);
	if (type === "custom-curve") return (1 - curve) * x + curve * power;
	return x;
}

interface Span {
	start: number;
	end: number;
}

function touchingClips(clips: readonly Span[], from: number, to: number): number {
	return clips.findIndex((clip, i) => {
		const next = clips[i + 1];
		return (
			next !== undefined &&
			Math.abs(clip.end - next.start) < 1e-9 &&
			from < clip.end &&
			clip.end < to
		);
	});
}

const stopped = () => transport.state !== "Playing";
const selectedAudio = () => project.tracks.filter((track) => track.selected && isAudio(track));

/** Joins the two touching clips the selection spans on each selected track, keeping audio past their edges. */
function crossfadeClips(): void {
	const { start, end } = project.selection;
	const pairs = selectedAudio().map((track) => ({
		track,
		at: touchingClips(track.clips, start, end),
	}));
	const found = pairs.filter(({ at }) => at >= 0);
	if (found.length === 0)
		throw new Error("Select across the boundary of two touching clips to crossfade them.");
	for (const { track, at } of found) {
		const [first, second] = track.clips.slice(at, at + 2);
		const joined = { ...first, end: second?.end ?? 0 } as Track["clips"][number];
		const clips = [...track.clips.slice(0, at), joined, ...track.clips.slice(at + 2)];
		setProject("tracks", (each) => each.id === track.id, { clips });
	}
	pushState("Applied effect: Crossfade Clips", "Crossfade Clips");
}

export const crossfadeClipsCommand = {
	...command("effect.crossfade-clips", "Crossfade Clips", undefined, crossfadeClips),
	enabled: stopped,
};

function endLevels(track: Track): [number, number] {
	const { start, end } = project.selection;
	const tenth = (end - start) / 10;
	const level = (from: number) => {
		const samples = audibleMono(track, [from, from + tenth]);
		return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / (samples.length || 1));
	};
	return [level(start), level(end - tenth)];
}

function faded(track: Track, out: boolean, settings: Args): Float32Array[] {
	const first = Math.round(project.selection.start * track.sampleRate);
	const last = Math.round(project.selection.end * track.sampleRate);
	const length = Math.max(1, last - first);
	const [type, curve] = [String(settings.fadeType), Number(settings.customCurve)];
	const gain = (i: number) => fadeInGain(type, curve, out ? 1 - i / length : i / length);
	return track.channels.map((samples) =>
		samples.map((x, i) => (i >= first && i < last ? x * gain(i - first) : x)),
	);
}

/** Fades one of two selected tracks out and the other in across the selection, or previews it. */
function crossfadeTracks(args: Args): void {
	const tracks = selectedAudio();
	if (project.selection.end <= project.selection.start || tracks.length === 0)
		throw new Error(noAudioMessage("Crossfade Tracks"));
	if (tracks.length !== 2)
		throw new Error("Crossfade Tracks needs exactly two selected audio tracks.");
	const settings = effectSettings(crossfadeTracksEffect, args);
	const outs = fadesOut(tracks.map(endLevels), String(settings.fadeDirection));
	const changed = tracks.map((track, i) => ({
		...track,
		channels: faded(track, outs[i] === true, settings),
	}));
	const { start, end } = project.selection;
	if (args.preview === true) {
		playPreview(changed, start, Math.min(end, start + previewLength()));
		return;
	}
	for (const { id, channels } of changed)
		setProject("tracks", (each) => each.id === id, { channels });
	pushState("Applied effect: Crossfade Tracks", "Crossfade Tracks");
}

const crossfadeTracksEffect = {
	id: "effect.crossfade-tracks",
	name: "Crossfade Tracks",
	fields: [
		choiceField("fadeType", "Fade type", [
			"Constant Gain",
			"Constant Power 1",
			"Constant Power 2",
			"Custom Curve",
		]),
		sliderField("customCurve", "Custom curve", [0, 1, 0.01]),
		choiceField("fadeDirection", "Fade direction", [
			"Automatic",
			"Alternating Out / In",
			"Alternating In / Out",
		]),
	],
	defaults: { fadeType: "constant-gain", customCurve: 0, fadeDirection: "automatic" },
	/** Channels pass through; the command does the fading. */
	process: (channels: Float32Array[]) => channels,
};
export const crossfadeTracksCommand = {
	...effectCommand(crossfadeTracksEffect),
	run: crossfadeTracks,
};
