import type { AudioAnalysis } from "@openware/tool-sdk/headless";
import type { Args, Command } from "./command.ts";
import { type Effect, effectCommand, effectSettings, noAudioMessage, setNotice } from "./effect.ts";
import { pushState } from "./history.ts";
import { addLabelTrack, isAudio, type Label, project, type Track } from "./project.ts";

/** Finds labels in a track's selected audio; `index` is the track's place among the selected. */
type Finder = (track: Track, span: [number, number], settings: Args, index: number) => Label[];

/** Command of an analyzer labelling the selected audio (dialog `dialog`): runs `find` per audio track, merges results in time order onto a new track `names.track`, or shows `names.none`. */
export function labelingCommand(
	dialog: Omit<Effect, "process">,
	find: Finder,
	names: { track: () => string; none: string },
): Command {
	const effect: Effect = { ...dialog, process: (channels) => channels };
	const analyze = (args: Args): AudioAnalysis => {
		const { start, end } = project.selection;
		const tracks = project.tracks.filter((track) => track.selected && isAudio(track));
		if (end <= start || tracks.length === 0) throw new Error(noAudioMessage(effect.name));
		const settings = effectSettings(effect, args);
		const labels = tracks.flatMap((track, i) => find(track, [start, end], settings, i));
		if (labels.length === 0) {
			setNotice({ title: effect.name, text: names.none });
			return { message: names.none };
		}
		addLabelTrack(
			names.track(),
			labels.sort((a, b) => a.start - b.start),
		);
		pushState(`Added labels with ${effect.name}`, effect.name);
		return {};
	};
	return { ...effectCommand(effect), run: (args) => (args.preview ? undefined : analyze(args)) };
}
