import type { CloudSaveRequest } from "@openware/tool-sdk";
import { type CloudFile, type OpenedCloudFile, OpenwareError } from "@openware/tool-sdk";
import { formatBytes } from "../format.ts";
import { ApiError, api, apiJson } from "./api.ts";
import { programWindow } from "./desktop-window.ts";

/** The largest file the cloud takes, as the accounts service has it. */
export const LARGEST_FILE = 100 * 1024 * 1024;

/** A cloud file with the folder it is in, or null at the top. Apps are not told the folder. */
export interface StoredFile extends CloudFile {
	folder: string | null;
}

export interface Folder {
	id: string;
	name: string;
	/** The folder it is in, or null at the top. */
	parent: string | null;
}

/** Why the cloud does not take a file of this size, or undefined when it does. */
export function tooLarge(size: number, left = Number.POSITIVE_INFINITY): string | undefined {
	if (size > LARGEST_FILE)
		return `The file is ${formatBytes(size)}, and the cloud takes files of up to ${formatBytes(LARGEST_FILE)}.`;
	if (size > left)
		return `The file is ${formatBytes(size)}, and your cloud storage has ${formatBytes(Math.max(0, left))} left.`;
	return undefined;
}

/** What an app hears in a desktop window whose program could not reach the website. */
export const NEEDS_CONNECTION =
	"Cloud files need a connection. Check your connection and try again.";

/** Whether the accounts service gave no answer of its own: the request never reached it. */
const unreached = (error: ApiError): boolean =>
	error.status === 0 || error.status >= 500 || error.code === "UNAVAILABLE";

/** Turns an accounts service failure into the error a tool sees through the bridge. */
function toOpenwareError(error: unknown): OpenwareError {
	if (!(error instanceof ApiError)) return new OpenwareError("INTERNAL", "Cloud storage failed");
	if (error.code === "SIGNED_OUT")
		return new OpenwareError("UNAVAILABLE", "Sign in to use cloud storage");
	if (error.code === "NOT_FOUND") return new OpenwareError("NOT_FOUND", error.message);
	if (error.code === "QUOTA_EXCEEDED") return new OpenwareError("QUOTA_EXCEEDED", error.message);
	if (error.code === "INVALID_REQUEST" || error.code === "CONFLICT")
		return new OpenwareError("INVALID_REQUEST", error.message);
	if (error.code === "RATE_LIMITED") return new OpenwareError("UNAVAILABLE", error.message);
	if (programWindow() !== null && unreached(error))
		return new OpenwareError("UNAVAILABLE", NEEDS_CONNECTION);
	return new OpenwareError("UNAVAILABLE", "Cloud storage is not available");
}

async function guarded<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (error) {
		throw toOpenwareError(error);
	}
}

export function listCloudFiles(accept: string[] = []): Promise<StoredFile[]> {
	const query = accept.length === 0 ? "" : `?accept=${encodeURIComponent(accept.join(","))}`;
	return guarded(() => apiJson<StoredFile[]>("GET", `/files${query}`));
}

/** A stored file's name and type, which the accounts service sends beside its bytes. */
const described = (response: Response) => ({
	name: decodeURIComponent(response.headers.get("X-File-Name") ?? ""),
	type: response.headers.get("X-File-Type") ?? "application/octet-stream",
});

export function openCloudFile(id: string): Promise<OpenedCloudFile> {
	return guarded(async () => {
		const response = await api("GET", `/files/${encodeURIComponent(id)}`);
		return {
			id,
			...described(response),
			modifiedAt: Number(response.headers.get("X-File-Modified") ?? 0),
			data: await response.arrayBuffer(),
			size: Number(response.headers.get("Content-Length") ?? 0),
		};
	}).then((file) => ({ ...file, size: file.data.byteLength }));
}

/**
 * A cloud file to save on the device. Its bytes stay in a Blob, which a download refers to, so
 * they are not also read into a buffer the way `openCloudFile` reads them for an app.
 */
export function downloadCloudFile(id: string): Promise<{ name: string; type: string; data: Blob }> {
	return guarded(async () => {
		const response = await api("GET", `/files/${encodeURIComponent(id)}`);
		return { ...described(response), data: await response.blob() };
	});
}

/** Saves a file: a new one into `folder`, or the contents of the one with the request's `id`. */
export async function saveCloudFile(
	request: CloudSaveRequest,
	folder: string | null = null,
): Promise<{ id: string }> {
	const body = request.data instanceof Blob ? request.data : new Blob([request.data as BlobPart]);
	const problem = tooLarge(body.size);
	if (problem !== undefined) throw new OpenwareError("QUOTA_EXCEEDED", problem);
	return guarded(async () => {
		const path = request.id === undefined ? "/files" : `/files/${encodeURIComponent(request.id)}`;
		const response = await api(request.id === undefined ? "POST" : "PUT", path, {
			body,
			headers: {
				"Content-Type": request.type ?? "application/octet-stream",
				"X-File-Name": encodeURIComponent(request.name),
				...(folder === null ? {} : { "X-File-Folder": folder }),
			},
		});
		const saved = (await response.json()) as CloudFile;
		return { id: saved.id };
	});
}

export function deleteCloudFile(id: string): Promise<void> {
	return guarded(async () => {
		await api("DELETE", `/files/${encodeURIComponent(id)}`);
	});
}

/** Renames a file or moves it to another folder. What is left out stays as it is. */
export function changeCloudFile(
	id: string,
	change: { name?: string; folder?: string | null },
): Promise<StoredFile> {
	return guarded(() => apiJson("PATCH", `/files/${encodeURIComponent(id)}`, change));
}

export const listFolders = (): Promise<Folder[]> => guarded(() => apiJson("GET", "/folders"));

export const createFolder = (name: string, parent: string | null): Promise<Folder> =>
	guarded(() => apiJson("POST", "/folders", { name, parent }));

export const changeFolder = (
	id: string,
	change: { name?: string; parent?: string | null },
): Promise<Folder> => guarded(() => apiJson("PATCH", `/folders/${encodeURIComponent(id)}`, change));

/** Deletes a folder with everything in it. */
export function deleteFolder(id: string): Promise<void> {
	return guarded(async () => {
		await api("DELETE", `/folders/${encodeURIComponent(id)}`);
	});
}
