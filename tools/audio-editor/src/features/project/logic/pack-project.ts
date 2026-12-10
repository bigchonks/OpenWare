import { strToU8, zipSync } from "fflate";

/** What a project file keeps of a track: its name, samples and clips, or a label track's labels. */
export interface SavedTrack {
	name: string;
	sampleRate: number;
	channels: Float32Array[];
	clips: { name: string; start: number; end: number }[];
	labels?: { text: string; start: number; end: number }[];
}

/** What a project file keeps: the tracks, and the metadata tags, each its name and value. */
export interface SavedProject {
	tracks: readonly SavedTrack[];
	tags: readonly (readonly [string, string])[];
}

/**
 * Packs a project into one file: a ZIP of project.json and each channel's 32-bit float samples,
 * stored without compression. Compressing float samples saves less than a tenth of their size and
 * takes over ten times as long, which every change would wait for, as the work kept to recover is
 * packed after each one.
 */
export function packProject({ tracks, tags }: SavedProject): Uint8Array {
	const files: Record<string, Uint8Array> = {};
	const saved = tracks.map(({ name, sampleRate, channels, clips, labels }, t) => {
		channels.forEach((samples, c) => {
			files[`${t}-${c}.f32`] = new Uint8Array(samples.slice().buffer);
		});
		return { name, sampleRate, channels: channels.length, clips, labels };
	});
	files["project.json"] = strToU8(JSON.stringify({ tracks: saved, tags }));
	return zipSync(files, { level: 0 });
}
