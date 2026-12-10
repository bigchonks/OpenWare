import type { AudioWaveform } from "@openware/tool-sdk/headless";
import type { Args, Command } from "../../model/command.ts";
import { project } from "../../model/project.ts";
import { isClipped, waveformShows } from "../../model/vertical-scale.ts";
import { trackWaveform } from "./logic/track-waveform.ts";

/** What a track's waveform draws across the visible time, a row per channel, and its clipped columns. */
function waveformOf({ track }: Args): AudioWaveform {
	const found = project.tracks[Number(track)];
	if (found === undefined) throw new Error(`There is no track ${String(track)}.`);
	const channels = trackWaveform(found, project.view);
	const clipped = (column: number[] | null) => waveformShows.clipping && !!column?.some(isClipped);
	return { channels, clipped: channels.map((columns) => columns.map(clipped)) };
}

export const commands: Command[] = [{ id: "track.waveform", name: "Waveform", run: waveformOf }];
