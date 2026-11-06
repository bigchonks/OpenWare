import { releases, type ShellTool } from "../releases.ts";
import { recent } from "./recent.ts";

/** The app a workspace opens, as released now. Opening it records it in Recently used. */
export function openApp(id: string): ShellTool | undefined {
	const tool = releases.find(id);
	if (tool !== undefined) recent.record(tool.id);
	return tool;
}
