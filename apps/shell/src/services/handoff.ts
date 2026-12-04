import type { OpenedFile } from "@openware/tool-sdk";
import { accepts } from "@openware/tool-sdk/protocol";
import { createRoot, createSignal } from "solid-js";
import type { ShellTool } from "../releases.ts";

/** A file on its way to another app, from the Files page or from an app that saved it. */
export interface HandoffFile {
	name: string;
	type: string;
	data: ArrayBuffer;
	lastModified: number;
}

/** Files that wait for one app. */
export interface Handoff {
	/** The app that receives the files. */
	target: string;
	/** The files, in the order they were handed over: at least one. */
	files: HandoffFile[];
	/** True once the target asked to open files of other types. */
	rejected: boolean;
}

/** How a notice names files: the one file by its name, several by their number. */
export function filesLabel(files: readonly { name: string }[]): string {
	const [first] = files;
	return files.length === 1 && first !== undefined ? first.name : `${files.length} files`;
}

/** How the banner names the waiting files: the first, and how many more there are. */
export function waitingLabel(files: readonly { name: string }[]): string {
	const [first] = files;
	if (first === undefined) return "";
	return files.length === 1 ? first.name : `${first.name} and ${files.length - 1} more`;
}

/** What the banner says of the files that wait for the app named `app`, or that it refused. */
export function bannerText(app: string, handoff: Handoff): string {
	const files = waitingLabel(handoff.files);
	const one = handoff.files.length === 1;
	if (!handoff.rejected)
		return `${files} ${one ? "is" : "are"} ready to open in ${app}. Use the app's open button.`;
	const [kind, were] = one ? ["this type of file", "was"] : ["these types of file", "were"];
	return `${app} does not open ${kind}, so ${files} ${were} not handed over.`;
}

// A map, not an object: a file may be named `x.constructor`, and an object has that key.
const TYPES: ReadonlyMap<string, string> = new Map([
	["aif", "audio/aiff"],
	["aiff", "audio/aiff"],
	["csv", "text/csv"],
	["flac", "audio/flac"],
	["gif", "image/gif"],
	["html", "text/html"],
	["jpeg", "image/jpeg"],
	["jpg", "image/jpeg"],
	["json", "application/json"],
	["m4a", "audio/mp4"],
	["md", "text/markdown"],
	["mid", "audio/midi"],
	["midi", "audio/midi"],
	["mp3", "audio/mpeg"],
	["mp4", "video/mp4"],
	["oga", "audio/ogg"],
	["ogg", "audio/ogg"],
	["opus", "audio/ogg"],
	["pdf", "application/pdf"],
	["png", "image/png"],
	["srt", "application/x-subrip"],
	["svg", "image/svg+xml"],
	["txt", "text/plain"],
	["wav", "audio/wav"],
	["webm", "video/webm"],
	["webp", "image/webp"],
	["xml", "application/xml"],
	["zip", "application/zip"],
]);

/** A file name's extension in lower case with its dot, such as `.wav`, or "" when it has none. */
export function extensionOf(name: string): string {
	const base = name.slice(name.lastIndexOf("/") + 1);
	const dot = base.lastIndexOf(".");
	return dot <= 0 ? "" : base.slice(dot).toLowerCase();
}

/** The type a browser gives a file with this name, for files stored without one. */
export function typeFromName(name: string): string {
	return TYPES.get(extensionOf(name).slice(1)) ?? "application/octet-stream";
}

/**
 * Apps that can receive the file named `fileName`, or every one of several files: they declare
 * files.open, are not where the files came from, and open files of each kind. An app that names
 * no kinds takes any file.
 */
export function handoffTargets(
	tools: readonly ShellTool[],
	source: string | undefined,
	fileName: string | readonly string[],
): ShellTool[] {
	const names = typeof fileName === "string" ? [fileName] : fileName;
	const extensions = names.map(extensionOf);
	return tools.filter((tool) => {
		if (tool.id === source || !tool.capabilities.includes("files.open")) return false;
		return (
			tool.opens.length === 0 || extensions.every((extension) => tool.opens.includes(extension))
		);
	});
}

const opened = (file: HandoffFile): OpenedFile => ({
	name: file.name,
	type: file.type,
	size: file.data.byteLength,
	lastModified: file.lastModified,
	data: file.data,
});

/**
 * At most one handoff waiting for an app, of one file or several, kept in memory for this page
 * session only. The target's next files.open call takes the files the app accepts.
 */
export function createHandoffs() {
	const [pending, setPending] = createSignal<Handoff | null>(null);

	return {
		pending,
		/** The handoff waiting for this app, if any. */
		waitingFor(app: string): Handoff | null {
			const current = pending();
			return current?.target === app ? current : null;
		},
		/** Keeps a copy of the files for `target`, replacing any earlier handoff. */
		offer(target: string, files: readonly HandoffFile[]): void {
			if (files.length === 0) return;
			const kept = files.map((file) => ({ ...file, data: file.data.slice(0) }));
			setPending({ target, files: kept, rejected: false });
		},
		discard(): void {
			setPending(null);
		},
		/**
		 * Gives `app` the waiting files its call accepts: every one when the call takes several,
		 * else the first, and the others keep waiting. Files of another type keep waiting too,
		 * marked as rejected once nothing is left that the app accepts. Nothing waits, or nothing
		 * fits: an empty list.
		 */
		take(app: string, accept?: readonly string[], multiple = false): OpenedFile[] {
			const current = pending();
			if (current?.target !== app) return [];
			const fitting = current.files.filter((file) => accepts(file, accept));
			const taken = multiple ? fitting : fitting.slice(0, 1);
			if (taken.length === 0) {
				setPending({ ...current, rejected: true });
				return [];
			}
			const left = current.files.filter((file) => !taken.includes(file));
			const refused = left.every((file) => !accepts(file, accept));
			setPending(left.length === 0 ? null : { target: app, files: left, rejected: refused });
			return taken.map(opened);
		},
	};
}

export const handoffState = createRoot(() => createHandoffs());
