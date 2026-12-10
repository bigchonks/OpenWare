import type { AudioTrack } from "@openware/tool-sdk/headless";
import type { Track } from "./project.ts";
import { spectrogramOf } from "./spectrogram.ts";
import { fullScale } from "./vertical-scale.ts";

/** A collapsed track's height in pixels: one row of controls. */
const COLLAPSED_HEIGHT = 40;
/** An audio, label, time or note track as the session's state gives it. */
export function waveTrack(track: Track): AudioTrack {
	const { name, selected, collapsed, gain, pan, mute, solo, format, labels } = track;
	const { type, bottom, top } = track.scale ?? fullScale();
	const height = collapsed ? COLLAPSED_HEIGHT : track.height;
	const base = { name, selected, collapsed, height };
	if (labels) return { kind: "label", ...base, labels: labels.map((label) => ({ ...label })) };
	if (track.points) return { kind: "time", ...base, points: track.points.map((at) => ({ ...at })) };
	if (track.notes)
		return { kind: "note", ...base, notes: track.notes.map((note) => ({ ...note })) };
	const shown = {
		...{ kind: "wave", ...base, gain, pan, mute, solo, format },
		channels: track.channels.length,
		rate: track.sampleRate,
		...{ scale: { bottom, top }, scaleType: type },
		cutLines: (track.cutLines ?? []).map((line) => line.at),
		...{ realtimeEffects: track.realtimeEffects ?? [], realtimeEnabled: !track.realtimeOff },
		...{ view: track.view ?? "waveform", spectrogram: spectrogramOf(track) },
		clips: track.clips.map(({ name, start, end, pitch = 0, speed = 100, envelope = [] }) => ({
			...{ name, start, end, pitch, speed },
			envelope: envelope.map(({ time, value }) => ({ time: start + time, value })),
		})),
	};
	return shown as unknown as AudioTrack;
}
