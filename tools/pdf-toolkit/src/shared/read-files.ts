import type { HeadlessFile } from "@openware/tool-sdk/headless";

/** The files chosen in a file input, each with its name and bytes. Empties the input, so the
 * same files can be chosen again. */
export async function readFiles(input: HTMLInputElement): Promise<HeadlessFile[]> {
	const files = [...(input.files ?? [])];
	input.value = "";
	return Promise.all(
		files.map(async (file) => ({
			name: file.name,
			bytes: new Uint8Array(await file.arrayBuffer()),
		})),
	);
}
