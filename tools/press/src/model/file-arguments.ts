import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import type { Arguments } from "./command.ts";

function isFile(file: unknown): file is HeadlessFile {
	if (typeof file !== "object" || file === null) return false;
	const { name, bytes }: Partial<Record<string, unknown>> = { ...file };
	return typeof name === "string" && bytes instanceof Uint8Array;
}

/** The files that the argument `files` holds, none where it is left out. Throws when it holds anything else. */
export function filesArgument({ files = [] }: Arguments): HeadlessFile[] {
	const given: readonly unknown[] | undefined = Array.isArray(files) ? files : undefined;
	if (!given?.every(isFile)) throw new Error(t("problem.files", { name: "files" }));
	return [...given];
}
