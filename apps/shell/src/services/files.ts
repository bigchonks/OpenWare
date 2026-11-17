import type { OpenedFile, OpenOptions, SaveRequest } from "@suite/tool-sdk";
import { releases, type ShellTool } from "../releases.ts";
import { handoffState, handoffTargets, typeFromName } from "./handoff.ts";
import { type ModalOwner, modalState } from "./modal.ts";
import { openWith } from "./open-with.ts";
import { appSource } from "./source.ts";
import { toastState } from "./toasts.ts";

type App = Pick<ShellTool, "id" | "name" | "project">;

function pick(input: HTMLInputElement): Promise<File[]> {
	return new Promise((resolve) => {
		input.addEventListener("change", () => resolve([...(input.files ?? [])]), { once: true });
		input.addEventListener("cancel", () => resolve([]), { once: true });
		input.click();
	});
}

async function read(file: File): Promise<OpenedFile> {
	return {
		name: file.name,
		type: file.type,
		size: file.size,
		lastModified: file.lastModified,
		data: await file.arrayBuffer(),
	};
}

/** Shows the browser file picker. Without a recent user gesture, asks first so the picker may open. */
async function openFiles(
	app: App,
	options: OpenOptions,
	session?: ModalOwner,
): Promise<OpenedFile[]> {
	const input = document.createElement("input");
	input.type = "file";
	input.multiple = options.multiple === true;
	if (options.accept !== undefined) input.accept = options.accept.join(",");
	const hasGesture = navigator.userActivation?.isActive ?? true;
	const files = hasGesture
		? await pick(input)
		: await modalState.open(
				{ kind: "choose-files", source: appSource(app), choose: () => pick(input) },
				session,
			);
	return Promise.all(files.map(read));
}

/**
 * Opens files for an app. A file handed to the app arrives straight away if the app accepts its
 * type; otherwise, or when nothing waits, the browser picker runs. `session` ties the question the
 * shell may ask first to the app's session.
 */
export async function openFilesFor(
	app: App,
	options: OpenOptions,
	session?: ModalOwner,
): Promise<OpenedFile[]> {
	const handed = handoffState.take(app.id, options.accept);
	if (handed === null) return openFiles(app, options, session);
	toastState.show(appSource(app), `Opened ${handed.name}`, "success");
	return [handed];
}

/** Starts a browser download of bytes the shell holds. */
export function downloadFile(name: string, data: BlobPart, type = "application/octet-stream") {
	const url = URL.createObjectURL(new Blob([data], { type }));
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Saves a file from an app as a download and offers to open it in another app. The bytes stay in
 * one Blob, which the download refers to; they are read into memory only for a handoff.
 */
export async function saveFileFor(app: App, request: SaveRequest): Promise<boolean> {
	const type = request.type ?? typeFromName(request.name);
	const blob = new Blob([request.data as BlobPart], { type });
	downloadFile(request.name, blob, type);
	const lastModified = Date.now();
	const read = async () => ({
		name: request.name,
		type,
		data: await blob.arrayBuffer(),
		lastModified,
	});
	const canHandOff = handoffTargets(releases.tools(), app.id).length > 0;
	const action = canHandOff
		? {
				label: "Open in another app",
				run: () => void openWith({ name: request.name, source: app.id }, read),
			}
		: undefined;
	toastState.show(appSource(app), `Saved ${request.name}`, "success", { action });
	return true;
}
