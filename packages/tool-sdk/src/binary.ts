import type { BinaryData } from "./types.ts";

// Tag checks instead of instanceof, so values from another realm (a frame, jsdom) are recognised.
export const tagOf = (value: unknown): string => Object.prototype.toString.call(value);

export const isArrayBuffer = (value: unknown): value is ArrayBuffer =>
	tagOf(value) === "[object ArrayBuffer]";
export const isUint8Array = (value: unknown): value is Uint8Array =>
	tagOf(value) === "[object Uint8Array]";
export const isBlob = (value: unknown): value is Blob =>
	tagOf(value) === "[object Blob]" || tagOf(value) === "[object File]";

export function isBinaryData(value: unknown): value is BinaryData {
	return isArrayBuffer(value) || isUint8Array(value) || isBlob(value);
}

export async function toArrayBuffer(data: BinaryData): Promise<ArrayBuffer> {
	if (isArrayBuffer(data)) return data;
	if (isUint8Array(data)) return new Uint8Array(data).buffer;
	return data.arrayBuffer();
}

/** The error for bytes files.print cannot take. */
export const NOT_A_PDF = "data must be a PDF";

const PDF_MARK = "%PDF-";
/** Readers accept a PDF whose mark comes a little later than its first byte. */
const PDF_MARK_WITHIN = 1024;

export function isPdf(data: ArrayBuffer): boolean {
	const start = new Uint8Array(data, 0, Math.min(data.byteLength, PDF_MARK_WITHIN));
	return new TextDecoder("latin1").decode(start).includes(PDF_MARK);
}

export function byteLength(data: BinaryData): number {
	return isBlob(data) ? data.size : data.byteLength;
}
