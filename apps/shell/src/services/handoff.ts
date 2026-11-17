import type { OpenedFile } from "@suite/tool-sdk";
import { accepts } from "@suite/tool-sdk/protocol";
import { createRoot, createSignal } from "solid-js";
import type { ShellTool } from "../releases.ts";

/** A file on its way to another app, from the Files page or from an app that saved it. */
export interface HandoffFile {
	name: string;
	type: string;
	data: ArrayBuffer;
	lastModified: number;
}

export interface Handoff extends HandoffFile {
	/** The app that receives the file. */
	target: string;
	/** True once the target asked to open files of other types. */
	rejected: boolean;
}

// A map, not an object: a file may be named `x.constructor`, and an object has that key.
const TYPES: ReadonlyMap<string, string> = new Map([
	["csv", "text/csv"],
	["gif", "image/gif"],
	["html", "text/html"],
	["jpeg", "image/jpeg"],
	["jpg", "image/jpeg"],
	["json", "application/json"],
	["md", "text/markdown"],
	["pdf", "application/pdf"],
	["png", "image/png"],
	["svg", "image/svg+xml"],
	["txt", "text/plain"],
	["webp", "image/webp"],
	["zip", "application/zip"],
]);

/** The type a browser gives a file with this name, for files stored without one. */
export function typeFromName(name: string): string {
	const dot = name.lastIndexOf(".");
	const extension = dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
	return TYPES.get(extension) ?? "application/octet-stream";
}

/** Apps that can receive a file: they declare files.open and are not where the file came from. */
export function handoffTargets(tools: readonly ShellTool[], source?: string): ShellTool[] {
	return tools.filter((tool) => tool.id !== source && tool.capabilities.includes("files.open"));
}

/**
 * At most one file waiting for an app, kept in memory for this page session only. The target's
 * next files.open call takes it if the app accepts its type.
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
		/** Keeps a copy of the file for `target`, replacing any earlier handoff. */
		offer(target: string, file: HandoffFile): void {
			setPending({ ...file, data: file.data.slice(0), target, rejected: false });
		},
		discard(): void {
			setPending(null);
		},
		/**
		 * Gives the waiting file to `app` and clears the handoff, if the app accepts its type. A file
		 * of another type keeps waiting, marked as rejected, and the app gets nothing.
		 */
		take(app: string, accept?: readonly string[]): OpenedFile | null {
			const current = pending();
			if (current?.target !== app) return null;
			if (!accepts(current, accept)) {
				setPending({ ...current, rejected: true });
				return null;
			}
			setPending(null);
			return {
				name: current.name,
				type: current.type,
				size: current.data.byteLength,
				lastModified: current.lastModified,
				data: current.data,
			};
		},
	};
}

export const handoffState = createRoot(() => createHandoffs());
