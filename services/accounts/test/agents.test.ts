import type { FromHub, ToHub } from "@openware/platform/agent-messages";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Hub, type HubStorage } from "../src/agents/hub.ts";
import { hubsOver } from "../src/agents/hubs.ts";
import { serveHub } from "../src/agents/serve-hub.ts";
import { handleAccounts } from "../src/handler.ts";
import { Browser, ORIGIN, type TestApi, testApi } from "./api.ts";

class MemoryStorage implements HubStorage {
	readonly held = new Map<string, unknown>();
	alarm = 0;
	get = async (key: string) => structuredClone(this.held.get(key)) as never;
	put = async (key: string, value: unknown) => void this.held.set(key, structuredClone(value));
	delete = async (keys: string[]) => {
		for (const key of keys) this.held.delete(key);
	};
	list = async ({ prefix }: { prefix: string }) =>
		new Map([...this.held].filter(([key]) => key.startsWith(prefix)).sort()) as never;
	deleteAll = async () => this.held.clear();
	setAlarm = async (time: number) => {
		this.alarm = time;
	};
}

const BACK = "http://localhost:53123/callback";
const VERIFIER = "v".repeat(43);
const url64 = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("base64url");

let api: TestApi;
let ada: Browser;
let hubs: Map<string, { hub: Hub; storage: MemoryStorage }>;

function hubOf(userId: string) {
	const known = hubs.get(userId);
	if (known !== undefined) return known;
	const storage = new MemoryStorage();
	const made = { hub: new Hub(storage), storage };
	hubs.set(userId, made);
	return made;
}

beforeAll(async () => {
	api = await testApi();
});
beforeEach(async () => {
	hubs = new Map();
	api.context.hubs = hubsOver((id) => ({ fetch: (request) => serveHub(hubOf(id).hub, request) }));
	ada = new Browser(api);
	await ada.signUp("Ada");
});

/** A request of an AI app: no cookie and no Origin. */
const outside = (method: string, path: string, init: RequestInit = {}) =>
	handleAccounts(new Request(`${ORIGIN}${path}`, { method, ...init }), api.context);

async function registered(redirects = [BACK], name = "Claude Code"): Promise<string> {
	const response = await outside("POST", "/api/agents/register", {
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ client_name: name, redirect_uris: redirects }),
	});
	expect(response.status).toBe(201);
	return ((await response.json()) as { client_id: string }).client_id;
}

const challenge = async () =>
	url64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(VERIFIER)));

async function approved(client: string, redirect = BACK): Promise<string> {
	const body = { client, redirect, challenge: await challenge() };
	return (await ada.json("POST", "/api/agents/approve", body)).code;
}

const redeem = (code: string, client: string, more: Record<string, string> = {}) =>
	outside("POST", "/api/agents/token", {
		body: new URLSearchParams({
			grant_type: "authorization_code",
			...{ code, code_verifier: VERIFIER, client_id: client, redirect_uri: BACK },
			...more,
		}),
	});

async function connected(name?: string): Promise<string> {
	const client = await registered([BACK], name);
	const response = await redeem(await approved(client), client);
	expect(response.status).toBe(200);
	return ((await response.json()) as { access_token: string }).access_token;
}

async function ask(token: string, method: string, params: object = {}, headers = {}) {
	const response = await outside("POST", "/mcp", {
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...headers },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
	return { status: response.status, body: (await response.json()) as never as Answer };
}
interface Answer {
	result: { content: { text: string }[]; isError: boolean } & Record<string, never>;
	error: { code: number; message: string };
}

const use = async (token: string, name: string, args: object = {}) => {
	const { body } = await ask(token, "tools/call", { name, arguments: args });
	return { text: body.result.content[0]?.text ?? "", failed: body.result.isError };
};

/** A page of Ada's that answers calls with what it was asked. */
async function page(id: string, seen: number, open: string[] = [], answers = true) {
	const heard: FromHub[] = [];
	const closed: number[] = [];
	const { hub } = hubOf(await userId());
	const say = (message: ToHub) => hub.hear(id, JSON.stringify(message));
	await hub.join({
		id,
		close: (code) => closed.push(code),
		send(text) {
			const message = JSON.parse(text) as FromHub;
			heard.push(message);
			if (message.type === "who")
				say({
					...{ type: "here", id: message.id, seen },
					open: open.map((document) => ({ id: document, title: `T ${document}`, app: "Press" })),
				});
			if (message.type === "call" && answers)
				say({ type: "answer", id: message.id, ok: true, text: `${id} did ${message.tool}` });
		},
	});
	return { heard, closed, hub, say };
}
const userId = async () => (await ada.json("GET", "/api/me")).user.id as string;

describe("letting an AI app in", () => {
	it("tells an app that is not let in where to ask", async () => {
		const refused = await outside("POST", "/mcp", { body: "{}" });
		expect(refused.status).toBe(401);
		const about = `${ORIGIN}/.well-known/oauth-protected-resource/mcp`;
		expect(refused.headers.get("WWW-Authenticate")).toBe(`Bearer resource_metadata="${about}"`);
		const resource = await (await outside("GET", about.slice(ORIGIN.length))).json();
		expect(resource).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [ORIGIN] });
		const path = "/.well-known/oauth-authorization-server";
		expect(await (await outside("GET", path)).json()).toMatchObject({
			issuer: ORIGIN,
			authorization_endpoint: `${ORIGIN}/account/connect`,
			code_challenge_methods_supported: ["S256"],
		});
	});

	it("names the app to the person, and gives it a token once they agree", async () => {
		const client = await registered();
		const query = new URLSearchParams({ client_id: client, redirect_uri: BACK });
		expect(await ada.json("GET", `/api/agents/client?${query}`)).toEqual({
			name: "Claude Code",
			site: null,
		});
		const code = await approved(client);
		const [first, second] = [await redeem(code, client), await redeem(code, client)];
		expect(first.status).toBe(200);
		expect(await second.json()).toMatchObject({ error: "invalid_grant" });
		const { access_token: token } = (await first.json()) as { access_token: string };
		const { storage } = hubOf(await userId());
		expect(JSON.stringify([...storage.held])).not.toContain(token.split(".")[1]);
		expect(await ada.json("GET", "/api/agents")).toMatchObject({
			connections: [{ name: "Claude Code" }],
			paused: false,
		});
	});

	it("gives no token for a wrong proof, address or app, or a code that waited too long", async () => {
		const client = await registered();
		for (const wrong of [
			{ code_verifier: "w".repeat(43) },
			{ redirect_uri: "http://localhost:1/callback" },
			{ client_id: await registered([BACK], "Other") },
			{ code: "nothing" },
		])
			expect((await redeem(await approved(client), client, wrong)).status).toBe(400);
		const code = await approved(client);
		vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ["Date"] });
		expect((await redeem(code, client)).status).toBe(400);
		vi.useRealTimers();
		expect((await ada.json("GET", "/api/agents")).connections).toEqual([]);
	});

	it("sends the person back only to an address the app named, on their computer at any port", async () => {
		const client = await registered(["http://localhost/callback", "https://ai.example/back"]);
		const asked = async (redirect: string) => {
			const query = new URLSearchParams({ client_id: client, redirect_uri: redirect });
			return ada.request("GET", `/api/agents/client?${query}`);
		};
		expect((await asked("http://localhost:4000/callback")).status).toBe(200);
		expect(await (await asked("https://ai.example/back")).json()).toMatchObject({
			site: "ai.example",
		});
		for (const other of [
			"http://localhost:4000/other",
			"https://ai.example.evil.example/back",
			"https://ai.example/back?x=1",
			"javascript:alert(1)",
		])
			expect((await asked(other)).status, other).toBe(400);
		for (const redirect of [
			"http://ai.example/back",
			"javascript:alert(1)",
			"https://a@b.example/",
		]) {
			const response = await outside("POST", "/api/agents/register", {
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ redirect_uris: [redirect] }),
			});
			expect(response.status, redirect).toBe(400);
		}
	});

	it("knows an app by the address of its description too", async () => {
		const address = "https://ai.example/client.json";
		const about = { client_id: address, client_name: "Some AI", redirect_uris: [BACK] };
		const fetched = vi.fn(async () => Response.json(about));
		const usual = globalThis.fetch;
		vi.stubGlobal("fetch", fetched);
		const query = (id: string) =>
			`/api/agents/client?${new URLSearchParams({ client_id: id, redirect_uri: BACK })}`;
		expect(await ada.json("GET", query(address))).toMatchObject({ name: "Some AI" });
		about.client_id = "https://other.example/client.json";
		expect((await ada.request("GET", query(address))).status).toBe(400);
		fetched.mockClear();
		for (const id of ["http://ai.example/c", "https://ai.example/", "https://localhost/c", "x"])
			expect((await ada.request("GET", query(id))).status, id).toBe(400);
		expect(fetched).not.toHaveBeenCalled();
		vi.stubGlobal("fetch", usual);
	});
});

describe("an AI app that is let in", () => {
	it("speaks the protocol of either kind", async () => {
		const token = await connected();
		const old = await ask(token, "initialize", { protocolVersion: "2025-06-18" });
		expect(old.body.result).toMatchObject({ protocolVersion: "2025-06-18" });
		const { tools } = (await ask(token, "tools/list")).body.result as never as {
			tools: { name: string }[];
		};
		expect(tools.map(({ name }) => name)).toEqual(
			expect.arrayContaining(["list_documents", "run", "state", "send_file"]),
		);
		const params = { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } };
		const headers = { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "server/discover" };
		expect((await ask(token, "server/discover", params, headers)).body.result).toMatchObject({
			resultType: "complete",
			supportedVersions: expect.arrayContaining(["2026-07-28"]),
		});
		const mismatch = await ask(token, "tools/list", params, headers);
		expect([mismatch.status, mismatch.body.error.code]).toEqual([400, -32020]);
		const future = { _meta: { "io.modelcontextprotocol/protocolVersion": "2999-01-01" } };
		expect((await ask(token, "tools/list", future)).body.error.code).toBe(-32022);
		expect((await ask(token, "nothing")).body.error.code).toBe(-32601);
		const silent = await outside("POST", "/mcp", {
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
		});
		expect(silent.status).toBe(202);
	});

	it("works in the page that has the document, or the one used last", async () => {
		const token = await connected();
		expect(await use(token, "state")).toMatchObject({
			failed: true,
			text: expect.stringContaining("No Openware page is open"),
		});
		await page("old", 1, ["doc-1"]);
		const { heard } = await page("new", 2, ["doc-2"]);
		expect(heard[0]).toEqual({ type: "apps", names: ["Claude Code"], paused: false });
		expect(await use(token, "state")).toEqual({ text: "new did state", failed: false });
		expect((await use(token, "run", { document: "doc-1", steps: [] })).text).toBe("old did run");
		expect((await use(token, "open_document", { id: "doc-1" })).text).toBe("old did open_document");
		const { text } = await use(token, "list_documents");
		expect(text).toBe(`new did list_documents\ndoc-1  "T doc-1"  Press, open in another page`);
		expect(heard).toContainEqual(expect.objectContaining({ type: "call", app: "Claude Code" }));
	});

	it("hears that its page closed", async () => {
		const token = await connected();
		const { hub, heard } = await page("only", 1, [], false);
		const working = use(token, "state");
		await vi.waitFor(() => expect(heard.at(-1)?.type).toBe("call"));
		hub.leave("only");
		expect(await working).toMatchObject({ failed: true, text: expect.stringContaining("closed") });
	});

	it("stops when the person pauses it, and is out when they disconnect it", async () => {
		const token = await connected();
		const { heard, closed } = await page("only", 1, [], false);
		const working = use(token, "state");
		await vi.waitFor(() => expect(heard.at(-1)?.type).toBe("call"));
		await ada.request("POST", "/api/agents/pause", { paused: true });
		expect(await working).toMatchObject({ failed: true, text: expect.stringContaining("paused") });
		expect(heard).toContainEqual(expect.objectContaining({ type: "cancel" }));
		expect((await use(token, "state")).text).toContain("paused");
		await ada.request("POST", "/api/agents/pause", { paused: false });
		const [connection] = (await ada.json("GET", "/api/agents")).connections;
		expect((await ada.request("DELETE", `/api/agents/${connection.id}`)).status).toBe(204);
		expect((await ask(token, "ping")).status).toBe(401);
		expect(closed).toEqual([4010]);
	});

	it("reaches nobody else's pages, and nothing but them", async () => {
		const token = await connected();
		const grace = new Browser(api);
		await grace.signUp("Grace");
		const { id } = (await grace.json("GET", "/api/me")).user;
		expect((await ask(`${id}.${token.split(".")[1]}`, "ping")).status).toBe(401);
		for (const path of ["/api/me", "/api/files", "/api/app/account"]) {
			const headers = { Authorization: `Bearer ${token}` };
			const response = await outside("GET", path, { headers });
			if (path === "/api/me") expect(await response.json()).toMatchObject({ user: null });
			else expect(response.status, path).toBe(401);
		}
		expect((await outside("GET", "/api/agents")).status).toBe(401);
	});

	it("forgets apps and files with the account", async () => {
		const token = await connected();
		const { storage } = hubOf(await userId());
		const body = { password: "correct horse battery" };
		expect((await ada.request("DELETE", "/api/account", body)).status).toBe(204);
		expect(storage.held.size).toBe(0);
		expect((await ask(token, "ping")).status).toBe(401);
	});
});

describe("files", () => {
	it("come from the app's computer to the page, by their name", async () => {
		const token = await connected();
		const { text } = await use(token, "send_file", { name: "my photo.png" });
		const [, address = ""] = /'(http[^']+)'$/.exec(text) ?? [];
		const contents = new Uint8Array(1024 * 1024 + 7).map((_, index) => index % 251);
		const sent = await outside("PUT", address.slice(ORIGIN.length), { body: contents });
		expect(sent.status).toBe(200);
		const got = await ada.request("GET", "/api/agent-files/my%20photo.png");
		expect(Buffer.from(await got.arrayBuffer()).equals(contents)).toBe(true);
		expect((await ada.request("GET", "/api/agent-files/other.png")).status).toBe(404);
		const wrong = address.replace(/[0-9a-f]{32}/, "0".repeat(32)).slice(ORIGIN.length);
		expect((await outside("GET", wrong)).status).toBe(404);
	});

	it("go from the page to the app's computer, and are gone after ten minutes", async () => {
		await connected();
		const saved = await ada.request("POST", "/api/agent-files", new Uint8Array([1, 2, 3]), {
			"X-File-Name": "trip.docx",
		});
		const { address } = (await saved.json()) as { address: string };
		const fetched = await outside("GET", address.slice(ORIGIN.length));
		expect(new Uint8Array(await fetched.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
		expect(fetched.headers.get("Content-Disposition")).toBe("attachment");
		const { hub, storage } = hubOf(await userId());
		vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ["Date"] });
		expect((await outside("GET", address.slice(ORIGIN.length))).status).toBe(404);
		await hub.files.sweep();
		vi.useRealTimers();
		expect([...storage.held.keys()].filter((key) => /^(file|part):/.test(key))).toEqual([]);
	});
});

describe("a page without a WebSocket", () => {
	it("asks for what waits, and is gone when it stops asking", async () => {
		const token = await connected();
		const poll = (messages: ToHub[] = []) =>
			ada.json("POST", "/api/agents/poll", {
				page: "window",
				messages: messages.map((message) => JSON.stringify(message)),
			}) as Promise<{ messages: string[]; over: boolean }>;
		const read = async (answer: ReturnType<typeof poll>) =>
			(await answer).messages.map((text) => JSON.parse(text) as FromHub & { id: string });
		expect((await read(poll()))[0]).toMatchObject({ type: "apps" });
		const working = use(token, "state");
		const [who] = await read(poll());
		const [call] = await read(poll([{ type: "here", id: who?.id ?? "", seen: 1, open: [] }]));
		expect(call).toMatchObject({ type: "call", tool: "state" });
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const last = poll([{ type: "answer", id: call?.id ?? "", ok: true, text: "42" }]);
		expect((await working).text).toBe("42");
		await vi.advanceTimersByTimeAsync(25_000);
		expect((await last).messages).toEqual([]);
		await vi.advanceTimersByTimeAsync(45_000);
		vi.useRealTimers();
		expect((await use(token, "state")).text).toContain("No Openware page is open");
	});
});
