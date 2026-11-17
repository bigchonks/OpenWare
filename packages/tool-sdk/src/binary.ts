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

export function byteLength(data: BinaryData): number {
	return isBlob(data) ? data.size : data.byteLength;
}
