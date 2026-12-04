import { beforeAll, describe, expect, it, vi } from "vitest";
import { handleAccounts, ROUTE_NAMES } from "../src/handler.ts";
import { SESSION_SECONDS } from "../src/store.ts";
import { Browser, ORIGIN, STAGING, type TestApi, testApi } from "./api.ts";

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

	it("refuses a request one environment's shell sends to another's", async () => {
		const send = (url: string, origin: string) =>
			handleAccounts(
				new Request(`${url}/api/auth/login/options`, {
					method: "POST",
					headers: { Origin: origin, "Content-Type": "application/json" },
					body: "{}",
				}),
				api.context,
			);
		expect((await send(ORIGIN, STAGING)).status).toBe(403);
		expect((await send(STAGING, ORIGIN)).status).toBe(403);
		expect((await send(STAGING, STAGING)).status).toBe(200);
	});

	it("answers 409 when the passkey already belongs to an account", async () => {
		const first = new Browser(api);
		await first.signUp("Ada");
		const taken = first.authenticator.credentials[0]?.id ?? new Uint8Array(16);

		const second = new Browser(api);
		const started = await (
			await second.request("POST", "/api/auth/register/options", { displayName: "Eve" })
		).json();
		const random = vi.spyOn(crypto, "getRandomValues").mockImplementationOnce((array) => {
			(array as Uint8Array).set(taken);
			return array;
		});
		const response = await second.authenticator.create(started.options);
		random.mockRestore();
		const refused = await second.request("POST", "/api/auth/register/verify", {
			challengeId: started.challengeId,
			response,
		});
		expect(refused.status).toBe(409);
		expect((await refused.json()).error.code).toBe("CONFLICT");
		expect(second.cookie).toBe("");
	});

	it("answers 400, not a failure, for a name or an id no database row can hold", async () => {
		const browser = new Browser(api);
		const named = await browser.request("POST", "/api/auth/register/options", {
			displayName: "A\u0000da",
		});
		expect(named.status).toBe(400);
		for (const challengeId of ["-".repeat(36), "abc"]) {
			const verified = await browser.request("POST", "/api/auth/login/verify", {
				challengeId,
				response: { id: "AAAA" },
			});
			expect(verified.status).toBe(400);
		}
		const started = await (await browser.request("POST", "/api/auth/login/options", {})).json();
		const unnamed = await browser.request("POST", "/api/auth/login/verify", {
			challengeId: started.challengeId,
			response: { id: "A\u0000" },
		});
		expect(unnamed.status).toBe(400);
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

	it("needs a JSON body to sign out, as a page on another origin cannot send unasked", async () => {
		const browser = new Browser(api);
		await browser.signUp("Joan");
		expect((await browser.request("POST", "/api/auth/logout")).status).toBe(415);
		expect((await browser.request("POST", "/api/recovery-codes")).status).toBe(415);
		const me = await (await browser.request("GET", "/api/me")).json();
		expect(me).toMatchObject({ user: { displayName: "Joan" }, recoveryCodesLeft: 10 });
	});

	it("ends the session a browser held when it signs in again", async () => {
		const browser = new Browser(api);
		await browser.signUp("Katherine");
		const before = browser.cookie;
		expect((await browser.signIn()).status).toBe(200);
		expect(browser.cookie).not.toBe(before);

		const copied = new Browser(api);
		copied.cookie = before;
		expect((await copied.request("GET", "/api/passkeys")).status).toBe(401);
		expect((await browser.request("GET", "/api/passkeys")).status).toBe(200);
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
		expect((await refused.json()).error.code).toBe("UNKNOWN_PASSKEY");
	});

	it("renews a session in use, and sends the cookie again with its new lifetime", async () => {
		const browser = new Browser(api);
		const { user } = await (await browser.signUp("Radia")).json();
		const cookie = browser.cookie;
		const fresh = await browser.request("GET", "/api/me");
		expect(fresh.headers.get("Set-Cookie")).toBeNull();

		await api.sql`
			UPDATE sessions SET expires_at = now() + interval '20 days' WHERE user_id = ${user.id}`;
		const renewed = await browser.request("GET", "/api/me");
		expect(renewed.headers.get("Set-Cookie")).toBe(
			`${cookie}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}`,
		);
		expect((await renewed.json()).user.displayName).toBe("Radia");
		const [session] = await api.sql`
			SELECT expires_at > now() + interval '29 days' AS renewed FROM sessions
			WHERE user_id = ${user.id}`;
		expect(session?.renewed).toBe(true);
		expect((await browser.request("GET", "/api/me")).headers.get("Set-Cookie")).toBeNull();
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
		expect((await owner.request("GET", "/api/passkeys")).status).toBe(401);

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

	it("ends the session the browser held for another account", async () => {
		const owner = new Browser(api);
		const { recoveryCodes } = await (await owner.signUp("Mei")).json();

		const browser = new Browser(api);
		await browser.signUp("Noor");
		const before = browser.cookie;
		const recovered = await browser.request("POST", "/api/auth/recover", {
			code: String(recoveryCodes[0]),
		});
		expect(recovered.status).toBe(200);
		expect(browser.cookie).not.toBe(before);

		const copied = new Browser(api);
		copied.cookie = before;
		expect((await copied.request("GET", "/api/passkeys")).status).toBe(401);
		const me = await (await browser.request("GET", "/api/me")).json();
		expect(me).toMatchObject({ user: { displayName: "Mei" } });
	});

	it("keeps the last passkey", async () => {
		const browser = new Browser(api);
		await browser.signUp("Solo");
		const [only] = await (await browser.request("GET", "/api/passkeys")).json();
		const response = await browser.request("DELETE", `/api/passkeys/${only.id}`);
		expect(response.status).toBe(409);
		expect((await browser.request("DELETE", "/api/passkeys/%00")).status).toBe(404);
		expect((await browser.request("DELETE", "/api/passkeys/%E0%A4%A")).status).toBe(404);
	});

	it("signs the account's other browsers out when a passkey is removed", async () => {
		const laptop = new Browser(api);
		await laptop.signUp("Mary");
		const phone = new Browser(api);
		const started = await (await laptop.request("POST", "/api/passkeys/options", {})).json();
		const added = await laptop.request("POST", "/api/passkeys/verify", {
			challengeId: started.challengeId,
			response: await phone.authenticator.create(started.options),
		});
		expect(added.status).toBe(201);
		expect((await phone.signIn()).status).toBe(200);

		const [first] = await (await phone.request("GET", "/api/passkeys")).json();
		expect((await phone.request("DELETE", `/api/passkeys/${first.id}`)).status).toBe(204);
		expect((await laptop.request("GET", "/api/passkeys")).status).toBe(401);
		expect(await (await phone.request("GET", "/api/passkeys")).json()).toHaveLength(1);
	});
});

describe("rate limit", () => {
	const from = (address: string) => ({ "CF-Connecting-IP": address });

	it("refuses sign-in requests and usage events from an address over its limit", async () => {
		const browser = new Browser(api);
		api.limits.refused.add("auth:203.0.113.7").add("telemetry:203.0.113.7");
		const refused = await browser.request(
			"POST",
			"/api/auth/login/options",
			{},
			from("203.0.113.7"),
		);
		expect(refused.status).toBe(429);
		expect((await refused.json()).error.code).toBe("RATE_LIMITED");
		const event = { tool: "pdf-toolkit", name: "merged" };
		expect(
			(await browser.request("POST", "/api/telemetry", event, from("203.0.113.7"))).status,
		).toBe(429);

		const other = await browser.request("POST", "/api/auth/login/options", {}, from("203.0.113.8"));
		expect(other.status).toBe(200);
		expect(api.limits.asked).toContain("auth:203.0.113.8");
	});

	it("leaves requests without an address, and requests that read, alone", async () => {
		const browser = new Browser(api);
		const asked = api.limits.asked.length;
		expect((await browser.request("POST", "/api/auth/login/options", {})).status).toBe(200);
		expect((await browser.request("GET", "/api/me", undefined, from("203.0.113.7"))).status).toBe(
			200,
		);
		expect(api.limits.asked).toHaveLength(asked);
	});
});

describe("signed out", () => {
	it("gets 401 from every route but the ones for signing in and usage events", async () => {
		const open = ROUTE_NAMES.filter(
			(name) =>
				name === "GET /api/me" || name === "POST /api/telemetry" || name.includes(" /api/auth/"),
		);
		expect(open).toHaveLength(18);
		const browser = new Browser(api);
		for (const name of ROUTE_NAMES.filter((route) => !open.includes(route))) {
			const [method = "", path = ""] = name.split(" ");
			const response = await browser.request(
				method,
				path.replace(":id", crypto.randomUUID()),
				method === "GET" || method === "DELETE" ? undefined : {},
			);
			expect(response.status, name).toBe(401);
		}
	});
});
