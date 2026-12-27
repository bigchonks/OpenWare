import type { Openware } from "@openware/tool-sdk";

/** The kinds of picture that a slide shows, by the extensions that tell them. */
export const PICTURES = [".png", ".jpeg", ".gif", ".bmp", ".webp", ".svg"];

/** The files that the file picker offers. */
export const PICTURE_FILES = [...PICTURES, ".jpg"];

/** Asks for picture files. Gives none when the person chooses none. */
export async function choosePictures(
	openware: Openware,
	multiple: boolean,
): Promise<{ name: string; bytes: Uint8Array }[]> {
	const files = await openware.files.open({ accept: PICTURE_FILES, multiple }).catch(() => []);
	return files.map(({ name, data }) => ({ name, bytes: new Uint8Array(data) }));
}
