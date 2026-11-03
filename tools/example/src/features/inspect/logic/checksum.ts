import init, { adler32 } from "@crates/example-core";

let ready: Promise<unknown> | undefined;

/** Adler-32 checksum of `data` as eight hex digits, computed by the example-core crate. */
export async function checksum(data: ArrayBuffer): Promise<string> {
	ready ??= init();
	await ready;
	return adler32(new Uint8Array(data)).toString(16).padStart(8, "0");
}
