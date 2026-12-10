import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Args, type Command, command, runCommand } from "../../model/command.ts";
import { chooseFiles } from "../../model/files.ts";
import { pushState } from "../../model/history.ts";
import { addLabelTrack, project } from "../../model/project.ts";
import { addSaveFormat } from "../../model/session-parts.ts";
import { formatTime } from "../../shared/format-time.ts";
import { trackName } from "../../shared/track-name.ts";

type Label = { text: string; start: number; end: number };

function subRipSeconds(time: string): number {
	const [hours = Number.NaN, minutes = Number.NaN, seconds = Number.NaN] = time
		.replace(",", ".")
		.split(":")
		.map(Number);
	return hours * 3600 + minutes * 60 + seconds;
}

function subRipLabels(text: string): Label[] {
	return text
		.trim()
		.split(/\n\s*\n/)
		.map((cue) => {
			const lines = cue.split("\n");
			const at = lines.findIndex((line) => line.includes("-->"));
			const [start = "", end = ""] = (lines[at] ?? "").split("-->");
			const words = lines.slice(at + 1).join(" ");
			return { text: words, start: subRipSeconds(start), end: subRipSeconds(end) };
		});
}

function textLabels(text: string): Label[] {
	return text
		.split("\n")
		.filter((line) => line.trim() !== "" && !line.startsWith("\\"))
		.map((line) => {
			const [start = "", end = "", ...words] = line.split("\t");
			return { text: words.join("\t"), start: Number(start), end: Number(end) };
		});
}

function parseLabels(name: string, text: string): Label[] {
	const unix = text.replace(/\r\n?/g, "\n");
	const labels = name.toLowerCase().endsWith(".srt") ? subRipLabels(unix) : textLabels(unix);
	const readable = ({ start, end }: Label) => start >= 0 && end >= start;
	if (!labels.every(readable)) throw new Error(`${name} is not a label file that can be read.`);
	return labels.sort((a, b) => a.start - b.start);
}

function cue({ text, start, end }: Label, comma: boolean): string {
	const time = (seconds: number) => formatTime(seconds).replace(".", comma ? "," : ".");
	return `${time(start)} --> ${time(end)}\n${text}\n`;
}

function labelsText(labels: readonly Label[], name: string): string {
	const extension = name.toLowerCase().split(".").at(-1);
	if (extension === "srt")
		return labels.map((label, i) => `${i + 1}\n${cue(label, true)}`).join("\n");
	if (extension === "vtt")
		return `WEBVTT\n\n${labels.map((label) => cue(label, false)).join("\n")}`;
	return labels
		.map((label) => `${label.start.toFixed(6)}\t${label.end.toFixed(6)}\t${label.text}\n`)
		.join("");
}

const [exportingLabels, setExportingLabels] = createSignal(false);

function importLabels({ files }: Args): void {
	const read = (files as HeadlessFile[]).map(({ name, bytes }) => ({
		name: trackName(name),
		labels: parseLabels(name, new TextDecoder().decode(bytes)),
	}));
	for (const { name, labels } of read) {
		addLabelTrack(name, labels);
		pushState(`Imported labels from '${name}'`, "Import");
	}
}

const importCommand = command("file.import-labels", "Labels", undefined, importLabels);
/** File > Import > Labels. */
export const importLabelsItem: Command = {
	name: "Labels",
	run: () => chooseFiles(".txt,.srt", (files) => runCommand(importCommand, { files })),
};

const allLabels = () =>
	project.tracks.flatMap((track) => track.labels ?? []).sort((a, b) => a.start - b.start);
const labelsFile = (name: string): HeadlessFile => ({
	name,
	bytes: new TextEncoder().encode(labelsText(allLabels(), name)),
});
addSaveFormat("labels", ({ name }) => labelsFile(String(name ?? "labels.txt")));

/** File > Export Other > Export Labels; disabled without labels. */
export const exportLabelsItem: Command = {
	name: "Export Labels",
	enabled: () => allLabels().length > 0,
	run: () => setExportingLabels(true),
};
export const commands: Command[] = [importCommand];

export { exportingLabels, setExportingLabels };
