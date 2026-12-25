import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { type Arguments, Cancelled } from "./command.ts";
import { documentName, problem, setProblem } from "./document.ts";

/** What the interface saves files with. */
export interface Host {
	readonly openware: Openware;
	readonly session: HeadlessSession;
}

/** Has the session write a file and hands that to the user. Resolves with whether that worked, and shows why it did not. */
export async function writeFile(
	{ openware, session }: Host,
	options?: Arguments,
	type = "application/octet-stream",
): Promise<boolean> {
	try {
		const { name, bytes } = await session.save(options);
		return await openware.files.save({ name, data: bytes, type });
	} catch (error) {
		if (error instanceof Cancelled) return false;
		if (problem() === null) setProblem(t("problem.cannot-save", { file: documentName() }));
		return false;
	}
}
