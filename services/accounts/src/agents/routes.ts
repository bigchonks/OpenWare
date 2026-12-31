import type { AgentConnection } from "@openware/platform/agent-messages";
import type { EnvironmentConfig } from "@openware/platform/environments";
import { type AccountsContext, limited, type Route, signedIn } from "../context.ts";
import { HttpError, json, readJson, readLimited, stringField } from "../http.ts";
import { answersTo, clientId, clientOf, mayAnswerAt, readClient } from "./clients.ts";
import type { CallAnswer } from "./hub.ts";
import type { HubFile } from "./hub-files.ts";
import type { Hubs } from "./hubs.ts";
import { answerMcp } from "./mcp.ts";

// How a person's AI apps, such as Claude Code, come to work in the documents they have open (D90).
// The app finds out how to sign in, the person lets it in at /account/connect, and it gets a token
// that is good for this and nothing else: the account's hub keeps its hash.

const MCP = "/mcp";
const FILES = "/mcp/files/";
const RESOURCE = "/.well-known/oauth-protected-resource";
const SERVER = "/.well-known/oauth-authorization-server";
const TOKEN = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const MOST_MESSAGE = 4 * 1024 * 1024;
const MOST_FORM = 16 * 1024;

function hubsOf(context: AccountsContext): Hubs {
	if (context.hubs !== undefined) return context.hubs;
	throw new HttpError(404, "UNAVAILABLE", "AI apps cannot connect here");
}

/** A token or a code names its account, which is where its other half is known. */
const joined = (userId: string, secret: string) => `${userId}.${secret}`;

function halves(value: string): { userId: string; secret: string } | null {
	const [, userId, secret] = TOKEN.exec(value) ?? [];
	return userId === undefined || secret === undefined ? null : { userId, secret };
}

// What the page asks

const queryOf = (request: Request) => new URL(request.url).searchParams;

async function askedClient(id: string, redirect: string) {
	const client = await clientOf(id);
	if (!mayAnswerAt(client, redirect))
		throw new HttpError(400, "INVALID_REQUEST", "The app did not name that address");
	return client;
}

/** Who asks to be let in, for the page that asks the person. */
async function client(context: AccountsContext, request: Request): Promise<Response> {
	await signedIn(context, request);
	const [id = "", redirect = ""] = ["client_id", "redirect_uri"].map(
		(name) => queryOf(request).get(name) ?? "",
	);
	const { name } = await askedClient(id, redirect);
	return json(200, { name, site: answersTo(redirect) });
}

async function approve(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	const id = stringField(body, "client", 8_000);
	const redirect = stringField(body, "redirect", 500);
	const challenge = stringField(body, "challenge", 43);
	if (!CHALLENGE.test(challenge))
		throw new HttpError(400, "INVALID_REQUEST", "The app has to prove itself with S256");
	const { name } = await askedClient(id, redirect);
	const asked = { name, client: id, redirect, challenge };
	const { code } = await hubsOf(context).ask<{ code: string }>(user.id, "approve", asked);
	return json(200, { code: joined(user.id, code) });
}

async function connections(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const found = await hubsOf(context).ask<{ connections: AgentConnection[]; paused: boolean }>(
		user.id,
		"connections",
	);
	return json(200, found);
}

async function disconnect(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	await hubsOf(context).ask(user.id, "disconnect", { id });
	return json(204, null);
}

async function pause(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const { paused } = await readJson(request);
	await hubsOf(context).ask(user.id, "pause", { on: paused === true });
	return json(204, null);
}

/** Connects a page to the hub. A page's WebSocket carries its Origin, which no other site has. */
async function join(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	const user = await signedIn(context, request);
	if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
		throw new HttpError(426, "INVALID_REQUEST", "This address takes a WebSocket");
	if (request.headers.get("Origin") !== origin.shell_origin)
		throw new HttpError(403, "FORBIDDEN", "Unknown origin");
	return hubsOf(context).pass(user.id, "join", request);
}

/** The same without a WebSocket: gives the page's messages, and waits for the hub's. */
async function poll(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const body = await readJson(request, MOST_MESSAGE);
	const { messages } = body;
	const good = Array.isArray(messages) && messages.every((message) => typeof message === "string");
	if (!good) throw new HttpError(400, "INVALID_REQUEST", "messages has to be a list of texts");
	const page = stringField(body, "page", 64);
	return json(200, await hubsOf(context).ask(user.id, "poll", { page, messages }));
}

/** A file an AI app sent, by its name. */
async function sentFile(context: AccountsContext, request: Request, name: string) {
	const user = await signedIn(context, request);
	const asked = new Request(request.url, { method: "GET" });
	const what = `named?${new URLSearchParams({ name })}`;
	const response = await hubsOf(context).pass(user.id, what, asked);
	if (!response.ok) throw new HttpError(404, "NOT_FOUND", "No such file was sent");
	return response;
}

const fileAddress = (origin: EnvironmentConfig, userId: string, file: HubFile) =>
	`${origin.shell_origin}${FILES}${userId}/${file.id}/${file.key}/${encodeURIComponent(file.name)}`;

/** Takes a file the page saved for an AI app, and gives the address to fetch it from. */
async function keepFile(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	const user = await signedIn(context, request);
	const name = decodeURIComponent(request.headers.get("X-File-Name") ?? "");
	if (name === "" || name.length > 255)
		throw new HttpError(400, "INVALID_REQUEST", "Name the file in X-File-Name");
	const { file } = await hubsOf(context).ask<{ file: HubFile }>(user.id, "expect", { name });
	const query = new URLSearchParams({ id: file.id, key: file.key });
	const passed = new Request(request.url, {
		method: "PUT",
		body: request.body,
		duplex: "half",
	} as never);
	const response = await hubsOf(context).pass(user.id, `file?${query}`, passed);
	if (!response.ok) throw new HttpError(response.status, "INVALID_REQUEST", await response.text());
	return json(201, { address: fileAddress(origin, user.id, file) });
}

export const AGENT_ROUTES: Record<string, Route> = {
	"GET /api/agents": (c, r) => connections(c, r),
	"GET /api/agents/client": (c, r) => client(c, r),
	"POST /api/agents/approve": (c, r) => approve(c, r),
	"POST /api/agents/pause": (c, r) => pause(c, r),
	"GET /api/agents/join": (c, r, origin) => join(c, r, origin),
	"POST /api/agents/poll": (c, r) => poll(c, r),
	"POST /api/agent-files": (c, r, origin) => keepFile(c, r, origin),
	"GET /api/agent-files/:id": (c, r, _o, name) => sentFile(c, r, name),
	"DELETE /api/agents/:id": (c, r, _o, id) => disconnect(c, r, id),
};

// What an AI app asks. It is no browser: it sends no cookie, and none is read.

const oauthProblem = (error: string, description: string) =>
	json(400, { error, error_description: description });

/** What an app needs to know to ask to be let in (RFC 8414). */
function serverMetadata({ shell_origin: site }: EnvironmentConfig): Response {
	return json(200, {
		issuer: site,
		authorization_endpoint: `${site}/account/connect`,
		token_endpoint: `${site}/api/agents/token`,
		registration_endpoint: `${site}/api/agents/register`,
		response_types_supported: ["code"],
		response_modes_supported: ["query"],
		grant_types_supported: ["authorization_code"],
		code_challenge_methods_supported: ["S256"],
		token_endpoint_auth_methods_supported: ["none"],
		client_id_metadata_document_supported: true,
		authorization_response_iss_parameter_supported: true,
	});
}

/** Where the way in to `/mcp` is described (RFC 9728). */
function resourceMetadata({ shell_origin: site }: EnvironmentConfig): Response {
	return json(200, {
		resource: `${site}${MCP}`,
		resource_name: "Openware",
		authorization_servers: [site],
		bearer_methods_supported: ["header"],
	});
}

async function register(context: AccountsContext, request: Request): Promise<Response> {
	hubsOf(context);
	let said: ReturnType<typeof readClient>;
	try {
		said = readClient(await readJson(request));
	} catch (error) {
		if (!(error instanceof HttpError)) throw error;
		return oauthProblem("invalid_client_metadata", error.message);
	}
	return json(201, {
		client_id: clientId(said),
		client_name: said.name,
		redirect_uris: said.redirects,
		grant_types: ["authorization_code"],
		response_types: ["code"],
		token_endpoint_auth_method: "none",
	});
}

async function token(context: AccountsContext, request: Request): Promise<Response> {
	const tooLarge = () => new HttpError(413, "INVALID_REQUEST", "Request too large");
	const form = new URLSearchParams(
		new TextDecoder().decode(await readLimited(request, MOST_FORM, tooLarge)),
	);
	if (form.get("grant_type") !== "authorization_code")
		return oauthProblem("unsupported_grant_type", "Only authorization_code is supported");
	const code = halves(form.get("code") ?? "");
	const verifier = form.get("code_verifier") ?? "";
	const wrong = () => oauthProblem("invalid_grant", "That sign-in no longer works. Start it again");
	if (code === null || !VERIFIER.test(verifier)) return wrong();
	const given = {
		code: code.secret,
		verifier,
		client: form.get("client_id") ?? "",
		redirect: form.get("redirect_uri") ?? "",
	};
	const { token: made } = await hubsOf(context).ask<{ token: string | null }>(
		code.userId,
		"redeem",
		given,
	);
	if (made === null) return wrong();
	return json(200, { access_token: joined(code.userId, made), token_type: "Bearer" });
}

const quoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

async function mcp(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	const unknown = () => {
		const about = `${origin.shell_origin}${RESOURCE}${MCP}`;
		return json(
			401,
			{ error: "invalid_token", error_description: "Sign in to Openware" },
			{ "WWW-Authenticate": `Bearer resource_metadata="${about}"` },
		);
	};
	const held = /^Bearer (\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
	const known = held === undefined ? null : halves(held);
	if (known === null) return unknown();
	// The app offers to listen for messages of ours. There are none.
	if (request.method !== "POST") return json(405, null, { Allow: "POST" });
	const { userId, secret } = known;
	await limited(context, `mcp:${userId}`);
	const hubs = hubsOf(context);
	const { app } = await hubs.ask<{ app: AgentConnection | null }>(userId, "app", { token: secret });
	if (app === null) return unknown();
	const message = await readJson(request, MOST_MESSAGE);
	return answerMcp(request, message, async (tool, args) => {
		if (tool === "send_file") {
			const name = typeof args.name === "string" ? args.name.trim().slice(0, 255) : "";
			if (name === "") return { ok: false, text: "name is missing" };
			const { file } = await hubs.ask<{ file: HubFile }>(userId, "expect", { name });
			const address = quoted(fileAddress(origin, userId, file));
			return { ok: true, text: `Send it with: curl -sS -T ${quoted(name)} ${address}` };
		}
		const { answer } = await hubs.ask<{ answer: CallAnswer | null }>(userId, "call", {
			...{ token: secret, tool, args },
		});
		return answer ?? { ok: false, text: "The person disconnected this app from Openware" };
	});
}

/** Sends or fetches a file at an address that holds its secret. */
function transfer(context: AccountsContext, request: Request, path: string): Promise<Response> {
	const [userId = "", id = "", key = ""] = path.slice(FILES.length).split("/");
	if (!["GET", "PUT"].includes(request.method) || halves(joined(userId, "x".repeat(43))) === null)
		throw new HttpError(404, "NOT_FOUND", "No such file");
	return hubsOf(context).pass(userId, `file?${new URLSearchParams({ id, key })}`, request);
}

/** Answers what an AI app asks, or null for a path that is no app's. */
export async function agentRequest(
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
): Promise<Response | null> {
	const { pathname } = new URL(request.url);
	const asked = `${request.method} ${pathname}`;
	if (pathname === MCP) return mcp(context, request, origin);
	if (pathname.startsWith(FILES)) return transfer(context, request, pathname);
	if (asked === "POST /api/agents/token") return token(context, request);
	if (asked === "POST /api/agents/register") return register(context, request);
	if (asked === `GET ${SERVER}`) return serverMetadata(origin);
	if (asked === `GET ${RESOURCE}` || asked === `GET ${RESOURCE}${MCP}`)
		return resourceMetadata(origin);
	return null;
}
