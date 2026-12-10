import { strFromU8, unzipSync } from "fflate";
import type { SavedProject, SavedTrack } from "./pack-project.ts";

type Manifest = {
	tracks: (Omit<SavedTrack, "channels"> & { channels: number })[];
	tags?: unknown;
};

/** Whether `tags` is a list of name and value pairs of text. */
const isTagList = (tags: unknown): tags is [string, string][] =>
	Array.isArray(tags) &&
	tags.every(
		(tag) =>
			Array.isArray(tag) && tag.length === 2 && tag.every((part) => typeof part === "string"),
	);

/** Reads a project file that packProject made back: its tracks, and its tags, none in a file saved before tags were kept; throws when it is not one. */
export function unpackProject(data: Uint8Array): SavedProject & { tracks: SavedTrack[] } {
	const files = unzipSync(data);
	const json = files["project.json"];
	if (json === undefined) throw new Error("The file holds no project.");
	const { tracks, tags } = JSON.parse(strFromU8(json)) as Manifest;
	const unpacked = tracks.map((track, t) => ({
		...track,
		channels: Array.from(
			{ length: track.channels },
			(_, c) => new Float32Array((files[`${t}-${c}.f32`] ?? new Uint8Array()).slice().buffer),
		),
	}));
	return { tracks: unpacked, tags: isTagList(tags) ? tags : [] };
}
