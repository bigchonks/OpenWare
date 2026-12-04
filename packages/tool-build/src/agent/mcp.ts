import { type Catalog, describe, list, saveText } from "./catalog.ts";
import { type Io, part } from "./cli.ts";
import type { AgentSession } from "./session.ts";

// The Model Context Protocol server: JSON-RPC 2.0, one message to a line. It offers the six tools
// openware_native::agent offers for a native tool, with the same words (docs/agents.md).

/** The revisions of the protocol this server speaks, newest first. */
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

/** The most text a tool call returns: more would crowd out the rest of an agent's context. */
const MOST_TEXT = 20_000;

const object = (properties: Record<string, unknown>, required: string[]) => ({
	type: "object",
	properties,
	required,
});

const texts = { type: "array", items: { type: "string" } };

function tools(catalog: Catalog): unknown[] {
	return [
		{
			name: "commands",
			description:
				"Lists the tool's commands, one to a line: the id, then what it does. Give words to list only the commands with every one of them in their id or summary.",
			inputSchema: object(
				{ search: { type: "string", description: "Words to look for, such as fade or export" } },
				[],
			),
		},
		{
			name: "describe",
			description:
				"Describes commands in full: what each does, its arguments with their defaults, ranges and options, and what it resolves with. Call it before running a command for the first time.",
			inputSchema: object(
				{ commands: { ...texts, description: "Command ids, such as effect.amplify" } },
				["commands"],
			),
		},
		{
			name: "open",
			description: "Opens files in the tool, as its Open does.",
			inputSchema: object({ files: { ...texts, description: "File paths" } }, ["files"]),
		},
		{
			name: "run",
			description:
				"Runs one command on the open document and returns its result. A command that cannot run now answers with the problem a person would be shown, and changes nothing.",
			inputSchema: object(
				{
					command: { type: "string", description: "A command id from commands" },
					args: {
						type: "object",
						description:
							"The command's arguments by name, as describe lists them. An argument named files is a list of file paths.",
					},
				},
				["command"],
			),
		},
		{
			name: "state",
			description:
				'Returns the tool\'s state as JSON: the document and what is selected, playing or disabled. Give a path to return one part, such as ["tracks", 0].',
			inputSchema: object(
				{
					path: {
						type: "array",
						items: { type: ["string", "integer"] },
						description: "Keys and list indices leading to the part wanted",
					},
				},
				[],
			),
		},
		{
			name: "save",
			description: `Saves or exports the document to a file, as the tool's Save and Export do. Options:\n${saveText(catalog)}`,
			inputSchema: object(
				{
					path: { type: "string", description: "The file to write" },
					options: { type: "object", description: "Save options by name" },
				},
				["path"],
			),
		},
	];
}

function shown(value: unknown): string {
	const text =
		value === null || value === undefined
			? "Done."
			: typeof value === "string"
				? value
				: JSON.stringify(value, null, 2);
	if (text.length > MOST_TEXT) {
		throw new Error(
			`The answer is ${text.length} characters long. Ask for a part of it: state takes a path, and commands takes words to search for.`,
		);
	}
	return text;
}

type Given = Record<string, unknown>;

async function call(
	catalog: Catalog,
	session: AgentSession,
	name: string,
	given: Given,
): Promise<string> {
	if (name === "commands") {
		return shown(
			list(catalog, session.commands(), typeof given.search === "string" ? given.search : ""),
		);
	}
	if (name === "describe") {
		if (!Array.isArray(given.commands)) throw new Error("commands is a list of command ids");
		return (given.commands as unknown[])
			.map((id) => {
				const text = describe(catalog, String(id));
				if (text === undefined) throw new Error(`${String(id)} is not a command`);
				return text;
			})
			.join("\n\n");
	}
	if (name === "open") return shown(await session.open(given.files));
	if (name === "run") {
		if (typeof given.command !== "string") throw new Error("command is a command id");
		return shown(await session.run(given.command, given.args));
	}
	if (name === "state") return shown(part(session.state(), given.path));
	if (name === "save") {
		if (typeof given.path !== "string") throw new Error("path is the file to write");
		return `Saved ${given.path} (${await session.save(given.path, given.options)})`;
	}
	throw new Error(`${name} is not a tool of this server`);
}

/** What the server is: its name and version for clients, and the catalog its tools read. */
export interface Served {
	name: string;
	version: string;
	catalog: Catalog;
}

class RpcError extends Error {
	readonly code: number;

	constructor(code: number, text: string) {
		super(text);
		this.code = code;
	}
}

async function result(served: Served, session: AgentSession, request: Given): Promise<unknown> {
	const params = (request.params ?? {}) as Given;
	if (request.method === "initialize") {
		const asked = String(params.protocolVersion ?? "");
		return {
			protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
			capabilities: { tools: {} },
			serverInfo: { name: served.name, version: served.version },
			instructions: `${served.catalog.about} Every action of the tool is a command. Find one with commands, read its arguments with describe, open files with open, run commands with run, read the document with state and write it with save.`,
		};
	}
	if (request.method === "ping") return {};
	if (request.method === "tools/list") return { tools: tools(served.catalog) };
	if (request.method === "tools/call") {
		try {
			const given = (params.arguments ?? {}) as Given;
			const text = await call(served.catalog, session, String(params.name ?? ""), given);
			return { content: [{ type: "text", text }], isError: false };
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			return { content: [{ type: "text", text }], isError: true };
		}
	}
	throw new RpcError(-32601, `${String(request.method)} is not a method of this server`);
}

/** Serves requests until the input ends. A notification, which has no id, gets no answer. */
export async function serve(served: Served, session: AgentSession, io: Io): Promise<void> {
	for await (const line of io.lines()) {
		if (line.trim() === "") continue;
		let request: Given;
		try {
			request = JSON.parse(line) as Given;
		} catch {
			const error = { code: -32700, message: "The line is not JSON" };
			io.output(JSON.stringify({ jsonrpc: "2.0", id: null, error }));
			continue;
		}
		if (!("id" in request)) continue;
		try {
			const found = await result(served, session, request);
			io.output(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: found }));
		} catch (error) {
			const code = error instanceof RpcError ? error.code : -32603;
			const text = error instanceof Error ? error.message : String(error);
			io.output(JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code, message: text } }));
		}
	}
}
