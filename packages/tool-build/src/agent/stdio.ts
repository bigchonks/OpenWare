import { createInterface } from "node:readline";
import { text } from "node:stream/consumers";
import { type Io, serve, type Tool } from "./index.ts";

// A tool's command line and MCP server on the process's own standard input and output: what the
// file a build writes for agents (agent.mjs) and the launcher for a checkout (tool.ts) both run.

/** Serves the mode the process's arguments ask for and sets its exit code. */
export async function main(tool: Tool, args: readonly string[]): Promise<void> {
	// Whatever the tool prints goes to standard error: standard output carries answers only.
	console.log = console.error;
	console.info = console.error;
	console.debug = console.error;
	// A reader that has gone, as `head` does once it has what it wants, is no problem of the tool's.
	process.stdout.on("error", (error: NodeJS.ErrnoException) => {
		if (error.code === "EPIPE") process.exit(0);
	});
	const io: Io = {
		input: () => text(process.stdin),
		lines: () => createInterface({ input: process.stdin }),
		output: (line) => process.stdout.write(`${line}\n`),
		errors: (line) => process.stderr.write(`${line}\n`),
	};
	process.exitCode = await serve(tool, args, io);
}
