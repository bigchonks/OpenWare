import { SoftAuthenticator } from "@suite/e2e/passkeys";
import type { EnvironmentConfig } from "@suite/platform/environments";
import type { Release } from "@suite/platform/release";
import { COMMIT_A, toolEntry } from "@suite/platform/testing";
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
	const post = (path: string, body: unknown) =>
		api(
			new Request(`${ORIGIN}${path}`, {
				method: "POST",
				headers: { Origin: ORIGIN, "Content-Type": "application/json" },
				body: JSON.stringify(body),
			}),
		);

	const started = await (await post("/api/auth/register/options", { displayName: "Ada" })).json();
	expect(started.options.rp.id).toBe("app.localhost");
	const passkey = new SoftAuthenticator("app.localhost", ORIGIN);
	const done = await post("/api/auth/register/verify", {
		challengeId: started.challengeId,
		response: await passkey.create(started.options),
	});
	expect(done.status).toBe(200);
	expect(done.headers.get("Set-Cookie")).toMatch(/^suite_session=/);
	expect(done.headers.get("Set-Cookie")).not.toContain("Secure");

	expect((await post("/api/telemetry", { tool: "example", name: "opened" })).status).toBe(204);
});
