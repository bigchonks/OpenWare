import init, { adler32 } from "@crates/example-core";

let ready: Promise<unknown> | undefined;

/** Adler-32 checksum of `data` as eight hex digits, computed by the example-core crate. */
export async function checksum(data: ArrayBuffer): Promise<string> {
	// A failed load is forgotten, so the next call loads the crate again.
	ready ??= init().catch((failure: unknown) => {
		ready = undefined;
		throw failure;
	});
	await ready;
	return adler32(new Uint8Array(data)).toString(16).padStart(8, "0");
}
