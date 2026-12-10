import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";

let openwareFiles: Openware["files"] | undefined;

/** Has every chooser ask Openware for its files, so a file another app handed over arrives without a chooser. */
export function connectFiles(files: Openware["files"]): void {
	openwareFiles = files;
}

/** Asks Openware for files of the `accept` types, such as .wav, and passes on the files chosen with their bytes; choosing none passes on nothing. */
export function chooseFiles(accept: string, use: (files: HeadlessFile[]) => void): void {
	void openwareFiles
		?.open({ accept: accept.split(","), multiple: true })
		.then((opened) => {
			if (opened.length === 0) return;
			use(opened.map(({ name, data }) => ({ name, bytes: new Uint8Array(data) })));
		})
		.catch(() => undefined);
}
