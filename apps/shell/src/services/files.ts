import type { OpenedFile, OpenOptions, SaveRequest } from "@suite/tool-sdk";
import { toArrayBuffer } from "@suite/tool-sdk/protocol";
import { modalState } from "./modal.ts";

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
export async function openFiles(source: string, options: OpenOptions): Promise<OpenedFile[]> {
	const input = document.createElement("input");
	input.type = "file";
	input.multiple = options.multiple === true;
	if (options.accept !== undefined) input.accept = options.accept.join(",");
	const hasGesture = navigator.userActivation?.isActive ?? true;
	const files = hasGesture
		? await pick(input)
		: await modalState.open({ kind: "choose-files", source, choose: () => pick(input) });
	return Promise.all(files.map(read));
}

export async function saveFile(request: SaveRequest): Promise<boolean> {
	const blob = new Blob([await toArrayBuffer(request.data)], {
		type: request.type ?? "application/octet-stream",
	});
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = request.name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
	return true;
}
