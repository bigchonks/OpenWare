import { json } from "../http.ts";
import type { CallAnswer } from "./hub.ts";
import { AGENT_TOOLS, INSTRUCTIONS } from "./tools.ts";

// The Model Context Protocol over HTTP, for AI apps of either kind: those that start with
// `initialize`, up to version 2025-11-25, and those that send their version with each request.
// Every request stands alone and gets one JSON answer.

const MODERN = ["2026-07-28"];
const OLDER = ["2025-11-25", "2025-06-18", "2025-03-26"];
const META = "io.modelcontextprotocol/";
const SERVER = { name: "openware", title: "Openware", version: "1.0.0" };
/** The tools change only with a new version of this service. */
const LIST = { ttlMs: 60 * 60_000, cacheScope: "public" };

type Id = string | number;
type Params = Record<string, unknown>;

export type CallTool = (tool: string, args: Params) => Promise<CallAnswer>;

interface Asked {
	id: Id;
	method: string;
	params: Params;
	/** The version a request names itself, as those since 2026-07-28 do. */
	version: string | undefined;
}

interface Problem {
	code: number;
	message: string;
	data?: unknown;
}

const failure = (status: number, id: Id | null, error: Problem) =>
	json(status, { jsonrpc: "2.0", id, error });

const NO_REQUEST = { code: -32600, message: "That is no request" };

function versionOf(params: Params): string | undefined {
	const meta = params._meta as Params | undefined;
	const version = meta?.[`${META}protocolVersion`];
	return typeof version === "string" ? version : undefined;
}

/** What is wrong with a request that names its version, as its headers have to say the same. */
function versionProblem(request: Request, { id, method, params, version }: Asked): Response | null {
	if (version === undefined) return null;
	if (!MODERN.includes(version))
		return failure(400, id, {
			code: -32022,
			message: "Unsupported protocol version",
			data: { supported: [...MODERN, ...OLDER], requested: version },
		});
	const headers: [string, string | undefined][] = [
		["MCP-Protocol-Version", version],
		["Mcp-Method", method],
		["Mcp-Name", method === "tools/call" ? String(params.name) : undefined],
	];
	const wrong = headers.find(
		([name, value]) => value !== undefined && request.headers.get(name) !== value,
	);
	if (wrong === undefined) return null;
	const message = `Header mismatch: ${wrong[0]} does not match the body`;
	return failure(400, id, { code: -32020, message });
}

async function toolCall({ params }: Asked, call: CallTool): Promise<Params | string> {
	const { name, arguments: args = {} } = params;
	const tool = AGENT_TOOLS.find((candidate) => candidate.name === name);
	if (tool === undefined) return `There is no tool ${String(name)}`;
	if (typeof args !== "object" || args === null || Array.isArray(args))
		return "arguments has to be an object";
	const { ok, text } = await call(tool.name, args as Params);
	return { content: [{ type: "text", text }], isError: !ok };
}

/** The result of a request, a text for a problem with it, or undefined for an unknown method. */
async function resultOf(asked: Asked, call: CallTool): Promise<Params | string | undefined> {
	const capabilities = { tools: {} };
	switch (asked.method) {
		case "initialize": {
			const wanted = String(asked.params.protocolVersion);
			const protocolVersion = OLDER.includes(wanted) ? wanted : OLDER[0];
			return { protocolVersion, capabilities, serverInfo: SERVER, instructions: INSTRUCTIONS };
		}
		case "server/discover":
			return {
				...{ supportedVersions: [...MODERN, ...OLDER], capabilities },
				...{ instructions: INSTRUCTIONS, ...LIST },
			};
		case "ping":
			return {};
		case "tools/list":
			return { tools: AGENT_TOOLS, ...LIST };
		case "tools/call":
			return toolCall(asked, call);
		default:
			return undefined;
	}
}

/** Answers one message of an AI app that is let in. */
export async function answerMcp(
	request: Request,
	message: Params,
	call: CallTool,
): Promise<Response> {
	const { id, method, params } = message;
	if (typeof method !== "string") return failure(400, null, NO_REQUEST);
	// Nothing is asked with it, as when the app says that it is ready.
	if (id === undefined) return new Response(null, { status: 202 });
	if (typeof id !== "string" && typeof id !== "number") return failure(400, null, NO_REQUEST);
	const given = (typeof params === "object" && params !== null ? params : {}) as Params;
	const asked: Asked = { id, method, params: given, version: versionOf(given) };
	const problem = versionProblem(request, asked);
	if (problem !== null) return problem;
	const result = await resultOf(asked, call);
	if (result === undefined) {
		const unknown = { code: -32601, message: `Unknown method ${method}` };
		return failure(asked.version === undefined ? 200 : 404, id, unknown);
	}
	if (typeof result === "string") return failure(200, id, { code: -32602, message: result });
	const about = { resultType: "complete", _meta: { [`${META}serverInfo`]: SERVER } };
	return json(200, {
		jsonrpc: "2.0",
		id,
		result: asked.version === undefined ? result : { ...result, ...about },
	});
}
