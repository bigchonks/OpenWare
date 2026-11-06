import { beforeAll, describe, expect, it } from "vitest";
import { Browser, STAGING, type TestApi, testApi } from "./api.ts";

let api: TestApi;

beforeAll(async () => {
	api = await testApi();
});

describe("sign-up", () => {
	it("creates an account with a passkey, a session and 10 recovery codes", async () => {
		const browser = new Browser(api);
		const response = await browser.signUp("Ada");
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.user).toMatchObject({ displayName: "Ada", plan: "free" });
		expect(body.recoveryCodes).toHaveLength(10);
		expect(response.headers.get("Set-Cookie")).toMatch(/HttpOnly; SameSite=Lax/);

		const me = await (await browser.request("GET", "/api/me")).json();
		expect(me).toMatchObject({ user: body.user, storage: { used: 0 }, recoveryCodesLeft: 10 });
	});

	it("refuses a response from another origin or a reused challenge", async () => {
		const browser = new Browser(api);
		const started = await (
			await browser.request("POST", "/api/auth/register/options", { displayName: "Eve" })
		).json();
		const forged = await browser.authenticator.create(started.options, "https://evil.example");
		const refused = await browser.request("POST", "/api/auth/register/verify", {
			challengeId: started.challengeId,
			response: forged,
		});
		expect(refused.status).toBe(400);
		const honest = await browser.authenticator.create(started.options);
		const reused = await browser.request("POST", "/api/auth/register/verify", {
			challengeId: started.challengeId,
			response: honest,
		});
		expect(reused.status).toBe(400);
		expect(browser.cookie).toBe("");
	});

	it("refuses requests whose Origin is not a shell origin", async () => {
		const tool = new Browser(api, "http://pdf-toolkit.tools.localhost:4174");
		const response = await tool.request("POST", "/api/auth/login/options", {});
		expect(response.status).toBe(403);
	});
});

describe("sign-in", () => {
	it("signs in with the passkey, on production or staging, and signs out", async () => {
		const browser = new Browser(api);
		await browser.signUp("Grace");
		await browser.request("POST", "/api/auth/logout", {});
		expect((await (await browser.request("GET", "/api/me")).json()).user).toBeNull();

		expect((await browser.signIn()).status).toBe(200);
		expect((await (await browser.request("GET", "/api/me")).json()).user.displayName).toBe("Grace");

		const staging = new Browser(api, STAGING);
		staging.authenticator.credentials.push(...browser.authenticator.credentials);
		expect((await staging.signIn()).status).toBe(200);
	});

	it("refuses a replayed sign-in response", async () => {
		const browser = new Browser(api);
		await browser.signUp("Mallory");
		const started = await (await browser.request("POST", "/api/auth/login/options", {})).json();
		const response = await browser.authenticator.get(started.options);
		const body = { challengeId: started.challengeId, response };
		expect((await browser.request("POST", "/api/auth/login/verify", body)).status).toBe(200);
		expect((await browser.request("POST", "/api/auth/login/verify", body)).status).toBe(400);
	});

	it("refuses an unknown passkey", async () => {
		const stranger = new Browser(api);
		await stranger.signUp("Stranger");
		const other = new Browser(api);
		const started = await (await other.request("POST", "/api/auth/login/options", {})).json();
		const response = await stranger.authenticator.get(started.options);
		const forged = { ...response, id: "AAAA", rawId: "AAAA" };
		const refused = await other.request("POST", "/api/auth/login/verify", {
			challengeId: started.challengeId,
			response: forged,
		});
		expect(refused.status).toBe(400);
	});
});

describe("recovery", () => {
	it("signs in once per code, then lets the user add a passkey and replace the codes", async () => {
		const owner = new Browser(api);
		const { recoveryCodes } = await (await owner.signUp("Lin")).json();
		const code = String(recoveryCodes[0]);

		const lost = new Browser(api);
		const typed = code.toLowerCase().replaceAll("-", " ");
		expect((await lost.request("POST", "/api/auth/recover", { code: typed })).status).toBe(200);
		expect((await lost.request("POST", "/api/auth/recover", { code })).status).toBe(400);

		const started = await (await lost.request("POST", "/api/passkeys/options", {})).json();
		const response = await lost.authenticator.create(started.options);
		const added = await lost.request("POST", "/api/passkeys/verify", {
			challengeId: started.challengeId,
			response,
		});
		expect(added.status).toBe(201);
		expect(await (await lost.request("GET", "/api/passkeys")).json()).toHaveLength(2);

		const fresh = await (await lost.request("POST", "/api/recovery-codes", {})).json();
		expect(fresh.recoveryCodes).toHaveLength(10);
		const old = String(recoveryCodes[1]);
		expect(
			(await new Browser(api).request("POST", "/api/auth/recover", { code: old })).status,
		).toBe(400);
	});

	it("keeps the last passkey", async () => {
		const browser = new Browser(api);
		await browser.signUp("Solo");
		const [only] = await (await browser.request("GET", "/api/passkeys")).json();
		const response = await browser.request("DELETE", `/api/passkeys/${only.id}`);
		expect(response.status).toBe(409);
	});
});

describe("signed out", () => {
	it("gets 401 from every account endpoint", async () => {
		const browser = new Browser(api);
		for (const [method, path] of [
			["GET", "/api/passkeys"],
			["GET", "/api/files"],
			["POST", "/api/recovery-codes"],
			["POST", "/api/passkeys/options"],
		] as const) {
			const response = await browser.request(method, path, method === "POST" ? {} : undefined);
			expect(response.status, path).toBe(401);
		}
	});
});
