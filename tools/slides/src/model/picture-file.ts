import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import type { Arguments } from "./command.ts";
import {
	freePartPath,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { type PictureType, pictureType } from "./picture-type.ts";

/** A picture given to a command, with its kind. */
export interface PictureFile {
	readonly file: HeadlessFile;
	readonly type: PictureType;
}

/** The first picture that the argument files holds. Throws when there is none, or the `problem` with one of a kind that is not among `extensions`. */
export function pictureArgument(
	{ files }: Arguments,
	problem: "problem.picture-bullet" | "problem.paste-picture",
	extensions: readonly string[],
): PictureFile {
	const [file] = Array.isArray(files) ? (files as readonly Partial<HeadlessFile>[]) : [];
	const { name, bytes } = file ?? {};
	if (typeof name !== "string" || !(bytes instanceof Uint8Array)) {
		throw new Error(t("problem.no-picture"));
	}
	const type = pictureType(bytes);
	if (type === undefined || !extensions.includes(type.extension)) {
		throw new Error(t(problem, { file: name }));
	}
	return { file: { name, bytes }, type };
}

/** Adds a picture to the presentation for the slide at `slide`, with the id of the slide's relationship to it. */
export function addPicture(
	pack: OfficePackage,
	slide: string,
	{ file, type }: PictureFile,
): { pack: OfficePackage; id: string } {
	const path = freePartPath(pack, "ppt/media/image", type.extension);
	const added = withContentType(withPart(pack, path, file.bytes), path, type.mediaType);
	return relateParts(added, slide, "image", path);
}
