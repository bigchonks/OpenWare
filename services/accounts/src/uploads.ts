import { contentLength, HttpError, readLimited } from "./http.ts";
import { QuotaError } from "./limits.ts";

export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export const tooLarge = () => new HttpError(413, "QUOTA_EXCEEDED", "Files can be at most 100 MB");
export const storageFull = () =>
	new HttpError(413, "QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full");

/** The answer to a save past a limit: `counted` says it of a number of things, not of storage. */
export function overLimit(error: unknown, counted: string): never {
	if (!(error instanceof QuotaError)) throw error;
	if (error.limit === "storage") throw storageFull();
	throw new HttpError(413, "QUOTA_EXCEEDED", counted);
}

/**
 * The contents of a save and their size. A body of known length is passed on as it arrives, never
 * held whole here. The storage takes no stream of unknown length, so any other body is read first,
 * within the size limit.
 */
export async function fileContents(
	request: Request,
): Promise<{ contents: Uint8Array<ArrayBuffer> | ReadableStream; size: number }> {
	const declared = contentLength(request);
	if (declared === null || request.body === null) {
		const contents = await readLimited(request, MAX_FILE_BYTES, tooLarge);
		return { contents, size: contents.byteLength };
	}
	if (declared > MAX_FILE_BYTES) throw tooLarge();
	return { contents: request.body, size: declared };
}
