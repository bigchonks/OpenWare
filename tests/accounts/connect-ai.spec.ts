import { createHash, randomBytes } from "node:crypto";
import { expectAccessible, openTool, signIn } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

// A person's own AI app, as Claude Code does it: it finds out how to sign in, the person lets it in,
// and it works in the document they have open.

const ORIGIN = "http://app.localhost:4173";
const BACK = "http://localhost:49999/callback";
/** Text, the whole of it selected, and bold. */
const BOLD_TITLE = [
	{ command: "text.type", args: { text: "Our trip" } },
	{ command: "text.select", args: { paragraph: 1, start: 0, end: 8 } },
	{ command: "text.bold", args: { on: true } },
];
const app = (page: Page) => page.frameLocator('iframe[data-tool="example"]');

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
	const form = body instanceof URLSearchParams;
	return fetch(`${ORIGIN}${path}`, {
		method: "POST",
		body: form ? body : JSON.stringify(body),
		headers: { ...(form ? {} : { "Content-Type": "application/json" }), ...headers },
	});
}

/** Lets an app in through the page, and gives what it asks with. */
async function connect(page: Page) {
	const refused = await post("/mcp", {});
	const about = /resource_metadata="([^"]+)"/.exec(refused.headers.get("WWW-Authenticate") ?? "");
	const resource = await (await fetch(about?.[1] ?? "")).json();
	const [server] = resource.authorization_servers;
	const known = await (await fetch(`${server}/.well-known/oauth-authorization-server`)).json();
	const registered = await post(new URL(known.registration_endpoint).pathname, {
		client_name: "Claude Code",
		redirect_uris: [BACK],
	});
	const { client_id: client } = await registered.json();
	const verifier = randomBytes(32).toString("base64url");
	const address = new URL(known.authorization_endpoint);
	address.search = String(
		new URLSearchParams({
			...{ response_type: "code", client_id: client, redirect_uri: BACK, state: "mine" },
			code_challenge: createHash("sha256").update(verifier).digest("base64url"),
			code_challenge_method: "S256",
		}),
	);
	const other = await page.context().newPage();
	const back = other.waitForRequest((request) => request.url().startsWith(BACK));
	await other.route(`${BACK}*`, (route) => route.fulfill({ body: "Done" }));
	await other.goto(address.href);
	await expect(other.getByText("Claude Code wants to read and change")).toBeVisible();
	await expectAccessible(other);
	await other.getByRole("button", { name: "Allow" }).click();
	const answer = new URL((await back).url()).searchParams;
	expect(answer.get("state")).toBe("mine");
	await other.close();
	const token = await post(
		new URL(known.token_endpoint).pathname,
		new URLSearchParams({
			...{ grant_type: "authorization_code", code: answer.get("code") ?? "" },
			...{ client_id: client, redirect_uri: BACK, code_verifier: verifier },
		}),
	);
	const { access_token: held } = await token.json();
	return async (name: string, args: object = {}) => {
		const message = {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: args },
		};
		const response = await post("/mcp", message, { Authorization: `Bearer ${held}` });
		if (response.status !== 200) return { status: response.status, text: "", isError: true };
		const { result } = await response.json();
		return { status: 200, text: result.content[0].text as string, isError: result.isError };
	};
}

test("a person's AI app works in the document they have open, until they stop it", async ({
	page,
}) => {
	test.slow();
	await signIn(page, { name: "Ada" });
	await openTool(page, "example");
	await app(page).getByRole("textbox", { name: "Notes" }).fill("eggs");
	const use = await connect(page);

	await expect.poll(async () => (await use("list_documents")).text).toContain("Example, open now");
	const sign = page.getByText("Claude Code is working");
	await expect(sign).toBeVisible();
	await page.getByRole("button", { name: "Stop Claude Code" }).click();
	await expect(sign).toBeHidden();
	await expect(page.getByText("Your AI apps are paused")).toBeVisible();
	expect((await use("list_documents")).text).toContain("paused AI apps");
	await page.getByRole("button", { name: "Let them go on" }).click();
	await expect.poll(async () => (await use("list_documents")).isError).toBe(false);

	await page.goto("/connect");
	await expect(page.getByText(`${ORIGIN}/mcp`).first()).toBeVisible();
	await expectAccessible(page);
	await page.getByRole("button", { name: "Disconnect Claude Code" }).click();
	await expect(page.getByText("None is connected.")).toBeVisible();
	expect((await use("list_documents")).status).toBe(401);
});

test("it adds text to an open Press document and makes it bold", async ({ page }) => {
	test.slow();
	await signIn(page, { name: "Ada" });
	await openTool(page, "press");
	const press = page.frameLocator('iframe[data-tool="press"]');
	await expect(press.getByRole("button", { name: "Bold" })).toBeVisible({ timeout: 30_000 });
	const use = await connect(page);
	await expect.poll(async () => (await use("list_documents")).text).toContain("Press, open now");
	expect((await use("describe", { commands: ["text.bold"] })).text).toContain(
		"on (boolean): true or false",
	);
	expect(await use("run", { steps: BOLD_TITLE })).toMatchObject({ isError: false });
	const { text } = await use("state", { path: ["body", 0, "runs"] });
	expect(JSON.parse(text)).toMatchObject([{ text: "Our trip", bold: true }]);
	await press.getByRole("button", { name: "Undo", exact: true }).click();
	await expect
		.poll(async () => (await use("state", { path: ["body", 0, "runs"] })).text)
		.toContain('"bold":false');
});
