import { trackCommand } from "../../model/command.ts";
import { spliced } from "../../model/generator.ts";
import { pushState } from "../../model/history.ts";
import { setProject, type Track } from "../../model/project.ts";

/** Takes cut line `index` off `track`; `restore` puts its audio back, moving later lines with it. */
function takeLine(track: Track, index: number, restore: boolean): void {
	const lines = track.cutLines ?? [];
	const taken = lines[index];
	if (taken === undefined) throw new Error(`${track.name} has no cut line ${index}.`);
	const added = restore ? (taken.channels[0]?.length ?? 0) / taken.sampleRate : 0;
	const moved = lines.slice(index + 1).map((line) => ({ ...line, at: line.at + added }));
	const cutLines = [...lines.slice(0, index), ...moved];
	const audio = restore ? spliced(track, taken.at, taken.at, taken) : {};
	setProject("tracks", ({ id }) => id === track.id, { ...audio, cutLines });
	const [verb, name] = restore ? ["Expanded", "Expand"] : ["Removed", "Remove"];
	pushState(`${verb} cut line at t=${taken.at.toFixed(2)}`, `${name} Cut Line`);
}

export const restoreCommand = trackCommand("cut-line.restore", "Restore Cut Line", (track, args) =>
	takeLine(track, Number(args.line), true),
);
export const removeCommand = trackCommand("cut-line.remove", "Remove Cut Line", (track, args) =>
	takeLine(track, Number(args.line), false),
);
