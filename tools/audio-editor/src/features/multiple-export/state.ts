import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { zipSync } from "fflate";
import type { Args } from "../../model/command.ts";
import { audibleTracks, project, projectEnd, type Track } from "../../model/project.ts";

/** File naming: after the label or track, numbered before it, or numbered after a prefix. */
type Naming = "name" | "number-before" | "number-after";

const UNSAFE = /[\\/:*?"<>|]/g;

function fileNames(names: readonly string[], naming: Naming, prefix: string): string[] {
	const taken = new Set<string>();
	return names.map((name, i) => {
		const number = String(i + 1).padStart(2, "0");
		const clean = name.replace(UNSAFE, "_").trim() || "untitled";
		const base = {
			name: clean,
			"number-before": `${number}-${clean}`,
			"number-after": `${prefix}-${number}`,
		}[naming];
		let unique = base;
		for (let copy = 2; taken.has(unique.toLowerCase()); copy++) unique = `${base}-${copy}`;
		taken.add(unique.toLowerCase());
		return unique;
	});
}

type Label = { text: string; start: number; end: number };

/** Spans split at labels, named after each: a region's own span, a point's up to the next label or `end`; `before` adds the audio before the first. */
function labelSpans(labels: readonly Label[], end: number, before: boolean): Label[] {
	const sorted = [...labels].sort((a, b) => a.start - b.start);
	const spans = sorted.map((label, i) => ({
		text: label.text,
		start: label.start,
		end: label.end > label.start ? label.end : (sorted[i + 1]?.start ?? end),
	}));
	const first = sorted[0]?.start ?? 0;
	return before && first > 0 ? [{ text: "", start: 0, end: first }, ...spans] : spans;
}

interface Part {
	tracks: readonly Track[];
	start: number;
	end: number;
	name: string;
}

const projectName = () => project.name || project.tracks[0]?.name || "untitled";

/** A file per label of every label track and track heard, plus the audio before the first label if `before`. */
function labelParts(before: boolean): Part[] {
	const labels = project.tracks.flatMap((track) => track.labels ?? []);
	const tracks = audibleTracks();
	return labelSpans(labels, projectEnd(), before).map(({ text, start, end }) => ({
		...{ tracks, start, end },
		name: text || projectName(),
	}));
}

function trackParts(): Part[] {
	return audibleTracks()
		.filter((track) => track.clips.length > 0)
		.map((track) => ({
			tracks: [track],
			start: Math.min(...track.clips.map((clip) => clip.start)),
			end: Math.max(...track.clips.map((clip) => clip.end)),
			name: track.name,
		}));
}

/** One file per label, or per track when `split` is tracks, made by `encode`, named by `naming`, zipped. */
export async function exportMultiple(
	options: Args,
	encode: (part: Part) => Promise<HeadlessFile>,
): Promise<HeadlessFile> {
	const parts =
		options.split === "tracks"
			? trackParts()
			: labelParts(options.includeAudioBeforeFirstLabel === true);
	if (parts.length === 0)
		throw new Error(`There are no ${options.split === "tracks" ? "tracks" : "labels"} to export.`);
	const naming =
		options.naming === "number-before" || options.naming === "number-after"
			? options.naming
			: "name";
	const names = fileNames(
		parts.map((part) => part.name),
		naming,
		String(options.fileNamePrefix ?? projectName()),
	);
	const files = await Promise.all(
		parts.map((part, i) => encode({ ...part, name: names[i] ?? part.name })),
	);
	const entries = Object.fromEntries(files.map((file) => [file.name, file.bytes]));
	return { name: `${projectName()}.zip`, bytes: zipSync(entries) };
}
