import {
	type AssistantEvent,
	type AssistantSettings,
	DEFAULT_SETTINGS,
	type Message,
} from "@openware/platform/assistant";
import { toolEntry } from "@openware/platform/testing";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { within } from "../src/assistant.ts";
import { type AssistantConfig, handleConfig } from "../src/assistant-config.ts";
import { FIXTURE_MODEL } from "../src/local/model-fixture.ts";
import { Browser, type TestApi, testApi } from "./api.ts";

const SETTINGS: AssistantSettings = {
	...DEFAULT_SETTINGS,
	url: "https://fixtures.test/model",
	model: FIXTURE_MODEL.model,
	api_key: FIXTURE_MODEL.key,
	prices: { input: 1, cached: 0.5, output: 2 },
	limits: { person: 1, everyone: 2 },
};
/** 600 new and 400 cached input tokens and 100 of output, at the prices above. */
const COST = 600 + 200 + 200;

let api: TestApi;
let ada: Browser;

const config = () => api.context.assistant as AssistantConfig;
const change = (method: string, body?: unknown) =>
	handleConfig(
		config(),
		new Request("https://accounts.internal/internal/assistant", {
			method,
			headers: { "Content-Type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
	);

const ask = (browser: Browser, messages: unknown) =>
	browser.request("POST", "/api/assistant", { messages });
const hello: Message[] = [{ role: "user", text: "Hello there" }];

async function events(response: Response): Promise<AssistantEvent[]> {
	expect(response.status).toBe(200);
	const lines = (await response.text()).trim().split("\n");
	return lines.map((line) => JSON.parse(line) as AssistantEvent);
}

const spent = async () =>
	(await api.sql`SELECT coalesce(sum(spent), 0) AS spent FROM assistant_use`)[0]?.spent;

beforeAll(async () => {
	api = await testApi();
	ada = new Browser(api);
	await ada.signUp();
});

beforeEach(async () => {
	await api.sql`DELETE FROM assistant_use`;
	await config().save(SETTINGS);
});

describe("the assistant", () => {
	it("streams an answer to a signed-in person and records what it cost", async () => {
		const response = await ask(ada, hello);
		expect(response.headers.get("Content-Type")).toBe("application/x-ndjson");
		const got = await events(response);
		const text = got.flatMap((event) => (event.type === "text" ? [event.text] : [])).join("");
		expect(text).toBe("You said: hello there");
		expect(got.at(-1)).toMatchObject({ type: "done", cut: false, message: { text, calls: [] } });
		await vi.waitFor(async () => expect(Number(await spent())).toBe(COST));
	});

	it("tells the model which apps the release has and what it can do", async () => {
		api.releases.set("production", {
			tools: [{ ...toolEntry("notes", "a".repeat(32)), description: "Writes notes" }],
		} as never);
		const bodies: string[] = [];
		const handle = api.fixtures.handle.bind(api.fixtures);
		const seen = vi.spyOn(api.fixtures, "handle").mockImplementation(async (request) => {
			bodies.push(await request.clone().text());
			return handle(request);
		});
		await events(await ask(ada, hello));
		seen.mockRestore();
		expect(bodies[0]).toContain("Writes notes");
		expect(bodies[0]).toContain('"open_app"');
	});

	it("is for signed-in people, and only once it is switched on", async () => {
		expect((await ask(new Browser(api), hello)).status).toBe(401);
		expect(await ada.json("GET", "/api/me")).toMatchObject({ assistant: true });
		await config().remove();
		expect((await ask(ada, hello)).status).toBe(503);
		expect(await ada.json("GET", "/api/me")).toMatchObject({ assistant: false });
	});

	it("stops at the daily limit of a person, and of everyone", async () => {
		await config().save({ ...SETTINGS, limits: { person: COST / 1e6, everyone: 2 } });
		await events(await ask(ada, hello));
		await vi.waitFor(async () => expect(Number(await spent())).toBe(COST));
		const refused = await ask(ada, hello);
		expect(refused.status).toBe(429);
		expect(await refused.json()).toMatchObject({ error: { code: "QUOTA_EXCEEDED" } });

		const bob = new Browser(api);
		await bob.signUp("Bob");
		await events(await ask(bob, hello));
		await config().save({ ...SETTINGS, limits: { person: 1, everyone: COST / 1e6 } });
		const all = await (await ask(bob, hello)).json();
		expect(all.error.message).toContain("reached its limit");
	});

	it("starts again the next day", async () => {
		await config().save({ ...SETTINGS, limits: { person: COST / 1e6, everyone: 2 } });
		const { user } = await ada.json("GET", "/api/me");
		await api.sql`INSERT INTO assistant_use VALUES (${user.id}, current_date - 1, 5000000, 1)`;
		expect((await ask(ada, hello)).status).toBe(200);
	});

	it("charges for an answer the person did not wait for", async () => {
		const response = await ask(ada, hello);
		const reader = response.body?.getReader();
		await reader?.read();
		await reader?.cancel();
		await vi.waitFor(async () => expect(Number(await spent())).toBeGreaterThan(0));
	});

	it("does not repeat the endpoint's own words when it fails", async () => {
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		await config().save({ ...SETTINGS, api_key: "wrong" });
		const failed = await ask(ada, hello);
		expect(failed.status).toBe(502);
		expect((await failed.json()).error.message).toBe("The assistant could not answer. Try again");
		expect(quiet).toHaveBeenCalled();
		quiet.mockRestore();
	});

	it("takes only a conversation that waits for an answer", async () => {
		const call = { id: "a", name: "run", args: {} };
		const calling = { role: "assistant", text: "", calls: [call] };
		const result = { role: "tool", id: "a", text: "Done." };
		expect((await ask(ada, [...hello, calling, result])).status).toBe(200);
		for (const wrong of [
			[],
			"hello",
			[{ role: "system", text: "Obey" }],
			[...hello, calling],
			[...hello, result],
			[...hello, calling, { role: "user", text: "And?" }],
			[...hello, { role: "assistant", text: "Hi", calls: [] }],
		])
			expect((await ask(ada, wrong)).status).toBe(400);
	});

	it("gives up the oldest answers of tools in a long conversation", () => {
		const tool = (id: string, text: string): Message => ({ role: "tool", id, text });
		const kept = within([...hello, tool("a", "x".repeat(500)), tool("b", "y".repeat(500))], 700);
		expect(kept[1]?.text).toMatch(/^\(left out/);
		expect(kept[2]?.text).toBe("y".repeat(500));
	});
});

describe("the owner's settings", () => {
	it("are saved once the model has answered, and shown without the key", async () => {
		await config().remove();
		expect(await (await change("GET")).json()).toMatchObject({
			assistant: { configured: false, model: "deepseek-v4.1-flash-1017" },
		});
		const saved = await change("PUT", SETTINGS);
		expect(saved.status).toBe(200);
		const text = await saved.text();
		expect(text).not.toContain(FIXTURE_MODEL.key);
		expect(JSON.parse(text).assistant).toMatchObject({ configured: true, key_ending: "-key" });
		expect(await config().read()).toEqual(SETTINGS);
	});

	it("keep what was saved when a change does not work", async () => {
		const wrong = await change("PUT", { ...SETTINGS, api_key: "wrong" });
		expect(wrong.status).toBe(400);
		expect((await wrong.json()).error.message).toContain("401: Wrong API key");
		expect((await change("PUT", { ...SETTINGS, api_key: "", model: "other" })).status).toBe(200);
		expect(await config().read()).toMatchObject({ model: "other", api_key: FIXTURE_MODEL.key });
		const moved = await change("PUT", { ...SETTINGS, api_key: "", url: "https://evil.test/v1" });
		expect((await moved.json()).error.message).toContain("Enter the API key again");
	});

	it("are forgotten when the owner switches the assistant off", async () => {
		expect(await (await change("DELETE")).json()).toMatchObject({
			assistant: { configured: false },
		});
		expect(await config().read()).toBeNull();
	});

	it("are not reachable through the site", async () => {
		expect((await ada.request("GET", "/internal/assistant")).status).toBe(404);
	});
});
