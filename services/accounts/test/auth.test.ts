import { beforeAll, describe, expect, it } from "vitest";
import { handleAccounts, ROUTE_NAMES } from "../src/handler.ts";
import { SESSION_SECONDS } from "../src/store.ts";
import { Browser, ORIGIN, STAGING, type TestApi, testApi } from "./api.ts";

let api: TestApi;

beforeAll(async () => {
	api = await testApi();
});

describe("requests", () => {
	it("refuses requests whose Origin is not a shell origin", async () => {
		const tool = new Browser(api, "http://pdf-toolkit.tools.localhost:4174");
		const response = await tool.request("POST", "/api/auth/logout", {});
		expect(response.status).toBe(403);
	});

	it("refuses a request one environment's shell sends to another's", async () => {
		const send = (url: string, origin: string) =>
			handleAccounts(
				new Request(`${url}/api/auth/logout`, {
					method: "POST",
					headers: { Origin: origin, "Content-Type": "application/json" },
					body: "{}",
				}),
				api.context,
			);
		expect((await send(ORIGIN, STAGING)).status).toBe(403);
		expect((await send(STAGING, ORIGIN)).status).toBe(403);
		expect((await send(STAGING, STAGING)).status).toBe(204);
	});
});

describe("sign-in", () => {
	it("signs in on production or staging, and signs out", async () => {
		const browser = new Browser(api);
		await browser.signUp("Grace");
		await browser.request("POST", "/api/auth/logout", {});
		expect((await (await browser.request("GET", "/api/me")).json()).user).toBeNull();

		expect((await browser.signIn()).status).toBe(200);
		expect((await (await browser.request("GET", "/api/me")).json()).user.displayName).toBe("Grace");

		const staging = new Browser(api, STAGING);
		staging.email = browser.email;
		expect((await staging.signIn()).status).toBe(200);
	});

	it("needs a JSON body to sign out, as a page on another origin cannot send unasked", async () => {
		const browser = new Browser(api);
		await browser.signUp("Joan");
		expect((await browser.request("POST", "/api/auth/logout")).status).toBe(415);
		const me = await (await browser.request("GET", "/api/me")).json();
		expect(me).toMatchObject({ user: { displayName: "Joan" } });
	});

	it("ends the session a browser held when it signs in again", async () => {
		const browser = new Browser(api);
		await browser.signUp("Katherine");
		const before = browser.cookie;
		expect((await browser.signIn()).status).toBe(200);
		expect(browser.cookie).not.toBe(before);

		const copied = new Browser(api);
		copied.cookie = before;
		expect((await copied.request("GET", "/api/files")).status).toBe(401);
		expect((await browser.request("GET", "/api/files")).status).toBe(200);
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

describe("rate limit", () => {
	const from = (address: string) => ({ "CF-Connecting-IP": address });

	it("refuses sign-in requests and usage events from an address over its limit", async () => {
		const browser = new Browser(api);
		api.limits.refused.add("auth:203.0.113.7").add("telemetry:203.0.113.7");
		const refused = await browser.request("POST", "/api/auth/logout", {}, from("203.0.113.7"));
		expect(refused.status).toBe(429);
		expect((await refused.json()).error.code).toBe("RATE_LIMITED");
		const event = { tool: "pdf-toolkit", name: "merged" };
		expect(
			(await browser.request("POST", "/api/telemetry", event, from("203.0.113.7"))).status,
		).toBe(429);

		const other = await browser.request("POST", "/api/auth/logout", {}, from("203.0.113.8"));
		expect(other.status).toBe(204);
		expect(api.limits.asked).toContain("auth:203.0.113.8");
	});

	it("leaves requests without an address, and requests that read, alone", async () => {
		const browser = new Browser(api);
		const asked = api.limits.asked.length;
		expect((await browser.request("POST", "/api/auth/logout", {})).status).toBe(204);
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
		expect(open).toHaveLength(13);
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
