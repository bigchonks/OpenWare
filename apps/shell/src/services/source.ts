import type { ShellTool } from "../releases.ts";

/** An app that asked for a dialog or sent a notice, shown with its tile and name. */
export interface AppSource {
	from: "app";
	name: string;
	project: string;
}

/**
 * Who a dialog or notice comes from. The shell's own are marked as such instead of carrying a
 * name, so an app cannot pass for the shell by the name it chooses.
 */
export type Source = { from: "shell" } | AppSource;

export const SHELL: Source = { from: "shell" };

export const appSource = (tool: Pick<ShellTool, "name" | "project">): AppSource => ({
	from: "app",
	name: tool.name,
	project: tool.project,
});
