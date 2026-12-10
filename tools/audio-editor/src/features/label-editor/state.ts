import { batch, createSignal } from "solid-js";
import { type Args, type Command, command } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { project, setProject } from "../../model/project.ts";

/** Label Editor row: label track index, text, times in seconds. */
export interface LabelRow {
	track: number;
	text: string;
	start: number;
	end: number;
}

/** Labels the rows give the label track at `track`, in time order, none ending before it starts. */
function labelsFromRows(
	rows: readonly LabelRow[],
	track: number,
): { text: string; start: number; end: number }[] {
	return rows
		.filter((row) => row.track === track)
		.map(({ text, start, end }) => ({
			text,
			start: Math.min(start, end),
			end: Math.max(start, end),
		}))
		.sort((a, b) => a.start - b.start);
}

const [labelEditorOpen, setLabelEditorOpen] = createSignal(false);

const rowOf = (row: Readonly<Record<string, unknown>>): LabelRow => ({
	track: Number(row.track),
	text: String(row.text ?? ""),
	start: Number(row.start),
	end: Number(row.end ?? row.start),
});

function editLabels({ labels }: Args): void {
	const rows = (Array.isArray(labels) ? labels : [])
		.map(rowOf)
		.filter(({ start }) => Number.isFinite(start));
	batch(() => {
		project.tracks.forEach((track, index) => {
			if (track.labels) setProject("tracks", index, "labels", labelsFromRows(rows, index));
		});
	});
	pushState("Edited labels", "Label");
}

const editCommand = command("edit.label-editor", "Label Editor", undefined, editLabels);
export const commands: Command[] = [editCommand];

export const labelEditorItem: Command = {
	name: "Label Editor",
	run: () => setLabelEditorOpen(true),
};

export const currentRows = (): LabelRow[] =>
	project.tracks
		.flatMap((track, index) =>
			(track.labels ?? []).map(({ text, start, end }) => ({ track: index, text, start, end })),
		)
		.sort((a, b) => a.start - b.start);

export { editCommand, labelEditorOpen, setLabelEditorOpen };
