import { stat } from "node:fs/promises";
import { type Download, test } from "@playwright/test";

/** Times `run` and records the duration for the harness benchmark runner. */
export async function measure<T>(name: string, run: () => Promise<T>): Promise<T> {
	const started = performance.now();
	const result = await run();
	const ms = performance.now() - started;
	test
		.info()
		.annotations.push({ type: "openware-measure", description: JSON.stringify({ name, ms }) });
	return result;
}

/** Records the size of an output, such as a downloaded file, so size regressions are caught. */
export function recordSize(name: string, bytes: number): void {
	test
		.info()
		.annotations.push({ type: "openware-size", description: JSON.stringify({ name, bytes }) });
}

/** Size in bytes of a finished download, for `recordSize`. */
export async function downloadSize(download: Download): Promise<number> {
	const path = await download.path();
	return (await stat(path)).size;
}
