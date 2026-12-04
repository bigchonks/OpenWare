import type { CloudSaveRequest } from "@openware/tool-sdk";
import { type CloudFile, type OpenedCloudFile, OpenwareError } from "@openware/tool-sdk";
import { ApiError, api, apiJson } from "./api.ts";
import { desktopWindow } from "./desktop-window.ts";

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
	if (error.code === "INVALID_REQUEST") return new OpenwareError("INVALID_REQUEST", error.message);
	if (desktopWindow() !== null && unreached(error))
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

export function listCloudFiles(accept: string[] = []): Promise<CloudFile[]> {
	const query = accept.length === 0 ? "" : `?accept=${encodeURIComponent(accept.join(","))}`;
	return guarded(() => apiJson<CloudFile[]>("GET", `/files${query}`));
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

export function saveCloudFile(request: CloudSaveRequest): Promise<{ id: string }> {
	return guarded(async () => {
		const body = request.data instanceof Blob ? request.data : new Blob([request.data as BlobPart]);
		const path = request.id === undefined ? "/files" : `/files/${encodeURIComponent(request.id)}`;
		const response = await api(request.id === undefined ? "POST" : "PUT", path, {
			body,
			headers: {
				"Content-Type": request.type ?? "application/octet-stream",
				"X-File-Name": encodeURIComponent(request.name),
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
