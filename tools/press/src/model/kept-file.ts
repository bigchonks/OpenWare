import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { setProblem } from "./document.ts";

/** The scratch storage of this device, or undefined for a session that keeps nothing. */
export type Scratch = HeadlessPlatform["scratch"] | undefined;

/** The value that a JSON file of the tool's scratch storage holds, or undefined where there is none that can be read. */
export async function readKeptFile(scratch: Scratch, path: string): Promise<unknown> {
	try {
		const data = await scratch?.read(path);
		return data ? JSON.parse(new TextDecoder().decode(data)) : undefined;
	} catch {
		return undefined;
	}
}

/** Keeps a value as a JSON file of the tool's scratch storage. The alert shows `problem` where that fails. */
export async function writeKeptFile(
	scratch: Scratch,
	path: string,
	{ value, problem }: { readonly value: unknown; readonly problem: string },
): Promise<void> {
	const data = new TextEncoder().encode(JSON.stringify(value));
	await scratch?.write(path, data).catch(() => setProblem(problem));
}
