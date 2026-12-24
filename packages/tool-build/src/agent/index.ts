import type { CreateSession } from "../../../tool-sdk/src/headless/index.ts";
import { batch, commands, describeAll, type Io, run, usage } from "./cli.ts";
import { type Served, serve as serveMcp } from "./mcp.ts";
import { AgentSession } from "./session.ts";

// A browser tool's command line and its Model Context Protocol server, over the headless session
// its src/headless.ts creates in Node: what openware_native::agent is for a native tool, with the
// same modes, tools and words (docs/agents.md).

export type { Catalog } from "../../../tool-sdk/src/agent/catalog.ts";
export type { Io } from "./cli.ts";

/** What a tool is served as: its name, its version, its catalog and how its session is made. */
export interface Tool extends Served {
	createSession: CreateSession;
}

/** The folders an MCP server may use: the current one and each `--dir`. */
function folders(args: readonly string[]): string[] {
	const found = [process.cwd()];
	for (let index = 0; index < args.length; index += 2) {
		const folder = args[index + 1];
		if (args[index] !== "--dir" || folder === undefined) {
			throw new Error(`mcp takes --dir FOLDER, not ${args[index]}`);
		}
		found.push(folder);
	}
	return found;
}

async function mode(tool: Tool, args: readonly string[], io: Io): Promise<void> {
	const [first, ...rest] = args;
	const session = async (within?: string[]) => new AgentSession(await tool.createSession(), within);
	if (first === "commands") commands(tool.catalog, await session(), rest, io);
	else if (first === "describe") describeAll(tool.catalog, rest, io);
	else if (first === "run") await run(await session(), rest, io);
	else if (first === "batch") await batch(await session(), rest, io);
	else if (first === "mcp") await serveMcp(tool, await session(folders(rest)), io);
	else if (first === "version" || first === "--version") io.output(tool.version);
	else io.output(usage(tool.name));
}

/** Serves the mode `args` ask for and resolves with the exit code. */
export async function serve(tool: Tool, args: readonly string[], io: Io): Promise<number> {
	try {
		await mode(tool, args, io);
		return 0;
	} catch (error) {
		io.errors(error instanceof Error ? error.message : String(error));
		return 1;
	}
}
