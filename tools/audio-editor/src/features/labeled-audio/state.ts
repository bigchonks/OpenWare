import { type Command, command } from "../../model/command.ts";
import { inOneStep } from "../../model/history.ts";
import { project } from "../../model/project.ts";
import { selectTime } from "../../model/selection.ts";
import { runInSession } from "../../model/session-parts.ts";
import { transport } from "../../model/transport.ts";

type Region = [start: number, end: number];
type RegionCopier = (regions: Region[]) => void;

function labelsInSelection(): Region[] {
	const { start, end } = project.selection;
	const labels = project.tracks
		.filter((track) => track.selected)
		.flatMap((track) => track.labels ?? [])
		.filter((label) => label.start >= start && label.end <= end)
		.map((label): Region => [label.start, label.end])
		.sort(([a], [b]) => a - b);
	return labels.reduce<Region[]>((merged, region) => {
		const last = merged.at(-1);
		if (last && region[0] < last[1]) last[1] = Math.max(last[1], region[1]);
		else merged.push([...region]);
		return merged;
	}, []);
}
const regionsInSelection = () => labelsInSelection().filter(([start, end]) => end > start);

/** Runs edit `id` on each region as one step `name`, shifting later ones by `closesUp`, then restores the selection. */
function onEachRegion(regions: Region[], [id, name]: [string, string], closesUp = false): void {
	if (regions.length === 0) return;
	const { start, end } = project.selection;
	let removed = 0;
	inOneStep(`${name} labeled audio`, name, () => {
		for (const [from, to] of regions) {
			selectTime(from - removed, to - removed);
			runInSession(id);
			if (closesUp) removed += to - from;
		}
	});
	selectTime(start, end - removed);
}

const ON_EACH_REGION: [string, string, string | undefined, string, boolean][] = [
	["edit.labeled-cut", "Cut", undefined, "edit.delete", true],
	["edit.labeled-delete", "Delete", undefined, "edit.delete", false],
	["edit.labeled-cut-leave-gap", "Cut and leave gap", "Alt+Shift+X", "edit.delete-leave-gap", true],
	[
		"edit.labeled-delete-leave-gap",
		"Delete and leave gap",
		"Alt+Shift+K",
		"edit.delete-leave-gap",
		false,
	],
	["edit.labeled-silence", "Silence Audio", undefined, "edit.silence", false],
	["edit.labeled-join", "Join", undefined, "clip.join", false],
	[
		"edit.labeled-detach-at-silences",
		"Detach at Silences",
		"Alt+Shift+J",
		"clip.detach-at-silences",
		false,
	],
];
const notPlaying = () => transport.state !== "Playing";
const labeled = (id: string, name: string, keys: string | undefined, run: () => void): Command => ({
	...command(id, name, keys, run),
	enabled: notPlaying,
});

/** Edits the audio under every region label in the selection; cuts and Copy use `copyRegions`. */
export function labeledAudioCommands(copyRegions: RegionCopier): Command[] {
	const onRegions = ON_EACH_REGION.map(([id, name, keys, edit, copies]) =>
		labeled(id, name, keys, () => {
			const regions = regionsInSelection();
			if (copies) copyRegions(regions);
			onEachRegion(regions, [edit, name], edit === "edit.delete");
		}),
	);
	return [
		...onRegions.slice(0, 5),
		labeled("edit.labeled-copy", "Copy", "Alt+Shift+C", () => copyRegions(regionsInSelection())),
		labeled("edit.labeled-split", "Split", undefined, () =>
			onEachRegion(labelsInSelection(), ["clip.split", "Split"]),
		),
		...onRegions.slice(5),
	];
}
