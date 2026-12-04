import { SoftAuthenticator } from "@openware/e2e/passkeys";
import type { EnvironmentConfig } from "@openware/platform/environments";
import type { Release } from "@openware/platform/release";
import { COMMIT_A, toolEntry } from "@openware/platform/testing";
import { expect, it } from "vitest";
import { nodeAccountsApi } from "../src/local/node-api.ts";
import { ORIGIN } from "./api.ts";
import { emptyDatabase } from "./database.ts";

const environments: EnvironmentConfig[] = [
	{ name: "production", shell_origin: ORIGIN, tools_origin: "http://{tool}.tools.localhost:4174" },
];

const release: Release = {
	id: "r1",
	environment: "production",
	created_at: "2026-11-06T00:00:00Z",
	commit: COMMIT_A,
	origin: "build",
	from: null,
	tools: [{ ...toolEntry("example", "0".repeat(32)), telemetry_events: ["opened"] }],
};

const site = async (request: Request) =>
	new URL(request.url).pathname === "/releases/current.json"
		? Response.json({ release })
		: new Response("Not found", { status: 404 });

it("migrates the database and serves accounts for the shell's host over plain HTTP", async () => {
	const api = await nodeAccountsApi(await emptyDatabase(), environments, site);
	let cookie = "";
	const send = async (method: string, path: string, body?: unknown) => {
		const response = await api(
			new Request(`${ORIGIN}${path}`, {
				method,
				headers: { Origin: ORIGIN, Cookie: cookie, "Content-Type": "application/json" },
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
			}),
		);
		cookie = response.headers.get("Set-Cookie")?.split(";")[0] ?? cookie;
		return response;
	};
	const post = (path: string, body: unknown) => send("POST", path, body);

	const started = await (await post("/api/auth/register/options", { displayName: "Ada" })).json();
	expect(started.options.rp.id).toBe("app.localhost");
	const passkey = new SoftAuthenticator("app.localhost", ORIGIN);
	const done = await post("/api/auth/register/verify", {
		challengeId: started.challengeId,
		response: await passkey.create(started.options),
	});
	expect(done.status).toBe(200);
	expect(done.headers.get("Set-Cookie")).toMatch(/^openware_session=/);
	expect(done.headers.get("Set-Cookie")).not.toContain("Secure");
	const { recoveryCodes } = await done.json();
	expect(recoveryCodes).toHaveLength(10);

	expect((await post("/api/telemetry", { tool: "example", name: "opened" })).status).toBe(204);

	// The statements that take a list or an absent value, sent as the Worker sends them: without
	// asking the database for its types first.
	const adding = await (await post("/api/passkeys/options", {})).json();
	const spare = new SoftAuthenticator("app.localhost", ORIGIN);
	const added = await post("/api/passkeys/verify", {
		challengeId: adding.challengeId,
		response: await spare.create(adding.options),
	});
	expect(added.status).toBe(201);
	const { id } = await added.json();
	expect((await send("DELETE", `/api/passkeys/${id}`)).status).toBe(204);
	const fresh = await (await post("/api/recovery-codes", {})).json();
	expect((await post("/api/auth/recover", { code: recoveryCodes[0] })).status).toBe(400);
	expect((await post("/api/auth/recover", { code: fresh.recoveryCodes[0] })).status).toBe(200);

	const file = (method: string, path: string, text?: string) =>
		api(
			new Request(`${ORIGIN}${path}`, {
				method,
				headers: {
					Origin: ORIGIN,
					Cookie: cookie,
					"Content-Type": "text/plain",
					"X-File-Name": "a",
				},
				...(text === undefined ? {} : { body: text }),
			}),
		);
	const saved = await file("POST", "/api/files", "first");
	expect(saved.status).toBe(201);
	const path = `/api/files/${(await saved.json()).id}`;
	expect((await file("PUT", path, "second")).status).toBe(200);
	expect(await (await file("GET", path)).text()).toBe("second");
	expect((await file("DELETE", path)).status).toBe(204);
});
