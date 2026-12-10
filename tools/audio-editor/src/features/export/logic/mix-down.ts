import { type EnvelopePoint, enveloped } from "../../../shared/enveloped.ts";
import { resample } from "./resample.ts";

interface Span {
	start: number;
	end: number;
	/** A clip's volume envelope, which shapes its audio in the mix. */
	envelope?: readonly EnvelopePoint[] | undefined;
}

/** What mixing needs of a track: its rate, its samples by timeline position, and the clips that place them. */
interface MixSource {
	sampleRate: number;
	channels: Float32Array[];
	clips: Span[];
	/** The track's gain in dB and pan in percent, from -100 (left) to 100 (right); 0 when left out. */
	gain?: number;
	pan?: number;
}

/** The time span, rate and channel count of a mix. */
interface MixShape extends Span {
	rate: number;
	channels: number;
}

/** The track channels that feed output channel `output`: all of them averaged into a mono mix, else the matching one. */
function feeds(trackChannels: number, outputs: number, output: number): number[] {
	if (outputs === 1) return Array.from({ length: trackChannels }, (_, channel) => channel);
	return [Math.min(output, trackChannels - 1)];
}

/** The level a track feeds an output channel at: its gain and, in a stereo mix, its pan, whose far side keeps full level. */
function level(track: MixSource, output: number, outputs: number): number {
	const pan = outputs === 2 ? (track.pan ?? 0) / 100 : 0;
	return 10 ** ((track.gain ?? 0) / 20) * Math.min(1, output === 0 ? 1 - pan : 1 + pan);
}
/** Adds `part` times `gain` into `out` from `offset` on, as far as `out` reaches. */
function addInto(out: Float32Array, part: Float32Array, offset: number, gain: number): void {
	const length = Math.min(part.length, out.length - offset);
	for (let i = 0; i < length; i++) out[offset + i] = (out[offset + i] ?? 0) + (part[i] ?? 0) * gain;
}

/** Adds the audio of one clip that lies inside the mix into `mix`, resampled to the mix's rate. */
function addClip(mix: Float32Array[], track: MixSource, clip: Span, shape: MixShape): void {
	const from = Math.max(clip.start, shape.start);
	const to = Math.min(clip.end, shape.end);
	if (to <= from) return;
	const offset = Math.round((from - shape.start) * shape.rate);
	const first = Math.round(from * track.sampleRate);
	const last = Math.round(to * track.sampleRate);
	const parts = track.channels.map((samples) => {
		const part = resample(samples.subarray(first, last), track.sampleRate, shape.rate);
		return enveloped(part, clip, from, shape.rate);
	});
	mix.forEach((out, output) => {
		const sources = feeds(parts.length, mix.length, output);
		const gain = level(track, output, mix.length) / sources.length;
		for (const channel of sources) addInto(out, parts[channel] ?? new Float32Array(), offset, gain);
	});
}

/** Sums the tracks, without limiting, into `shape.channels` channels covering `shape.start` to `shape.end`. */
export function mixDown(tracks: readonly MixSource[], shape: MixShape): Float32Array[] {
	const frames = Math.max(0, Math.round((shape.end - shape.start) * shape.rate));
	const mix = Array.from({ length: shape.channels }, () => new Float32Array(frames));
	for (const track of tracks) for (const clip of track.clips) addClip(mix, track, clip, shape);
	return mix;
}
