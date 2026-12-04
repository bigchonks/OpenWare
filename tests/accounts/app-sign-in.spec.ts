import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { hostname } from "node:os";
import { join, resolve } from "node:path";
import { expectAccessible, signIn } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

// Signing the Openware app in through the browser. The test stands in for the app: it makes the
// verifier, listens on this computer for the browser's answer and exchanges the code.
const FIXTURES = "http://127.0.0.1:4179";
const PASSWORD = "correct horse battery";
const DEVICE = "Ada's PC";

/** What the app makes for one sign-in: the challenge is the SHA-256 of the verifier's text. */
function attempt() {
	const verifier = randomBytes(32).toString("hex");
	return {
		verifier,
		challenge: createHash("sha256").update(verifier).digest("hex"),
		state: randomBytes(16).toString("hex"),
	};
}

/** The app's listener: answers the browser and gives what it brought. */
async function listen() {
	const server = createServer();
	const arrived = new Promise<URLSearchParams>((resolve) => {
		server.on("request", (request, response) => {
			const url = new URL(request.url ?? "/", "http://127.0.0.1");
			response.setHeader("Content-Type", "text/plain");
			response.end("The app has the answer");
			if (url.pathname === "/") resolve(url.searchParams);
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		port: (server.address() as AddressInfo).port,
		arrived,
		close: () => new Promise((resolve) => server.close(resolve)),
	};
}

function link(port: number, made: { challenge: string; state: string }): string {
	const query = new URLSearchParams({
		challenge: made.challenge,
		port: String(port),
		state: made.state,
		device: DEVICE,
	});
	return `/account/app?${query}`;
}

/** The debug build of the Openware app, which takes its platform from a settings file. */
const PROGRAM = process.env.OPENWARE_DESKTOP ?? resolve("target/native/debug/openware-desktop");

/** Runs the Openware app's command line in a home of its own. `said` gets what it prints as it does. */
function openwareApp(home: string, site: string) {
	mkdirSync(home, { recursive: true });
	const settings = join(home, "settings.json");
	// With a target the program opens no browser: the test is the browser.
	writeFileSync(
		settings,
		JSON.stringify({ version: "0.1.0", stable: site, preview: "", target: join(home, "update") }),
	);
	const env = {
		...process.env,
		OPENWARE_UPDATE_TEST: settings,
		OPENWARE_AGENT_HOME: join(home, "state"),
		OPENWARE_APPS_HOME: join(home, "apps"),
		OPENWARE_MENU_HOME: join(home, "menu"),
		OPENWARE_LANGUAGE: "en",
	};
	return (args: string[], said: (text: string) => void = () => {}) =>
		new Promise<{ code: number | null; out: string }>((done) => {
			const child = spawn(PROGRAM, args, { env, stdio: ["ignore", "pipe", "inherit"] });
			let out = "";
			child.stdout.on("data", (chunk: Buffer) => {
				out += chunk.toString();
				said(out);
			});
			child.on("close", (code) => done({ code, out }));
		});
}

const appCard = (page: Page) => page.getByRole("region", { name: "Openware app" });

test("the Openware app signs in through the browser", async ({ page, request }) => {
	await signIn(page, { name: "Ada" });
	const made = attempt();
	const app = await listen();
	try {
		await page.goto(link(app.port, made));
		await expect(page.getByRole("heading", { name: "Sign in to the Openware app" })).toBeVisible();
		await expect(
			page.getByText(`The Openware app on ${DEVICE} will be signed in as Ada.`),
		).toBeVisible();
		await expectAccessible(page);

		await page.getByRole("button", { name: "Continue", exact: true }).click();
		const answer = await app.arrived;
		expect(answer.get("state")).toBe(made.state);
		expect(answer.get("error")).toBeNull();
		const code = answer.get("code") ?? "";
		expect(code).not.toBe("");
		await expect(page.getByText("The app has the answer")).toBeVisible();

		// The app is no browser: it holds no cookie and sends no Origin.
		const exchanged = await request.post("/api/auth/app/token", {
			data: { code, verifier: made.verifier },
		});
		expect(exchanged.ok(), await exchanged.text()).toBe(true);
		const { token, user } = await exchanged.json();
		expect(user.displayName).toBe("Ada");
		const again = await request.post("/api/auth/app/token", {
			data: { code, verifier: made.verifier },
		});
		expect(again.status(), "a code works once").toBe(400);

		const held = { Authorization: `Bearer ${token}` };
		const account = await request.get("/api/app/account", { headers: held });
		expect((await account.json()).user.displayName).toBe("Ada");
	} finally {
		await app.close();
	}
});

test("the Account page lists the computer the Openware app is signed in on and signs it out", async ({
	page,
	request,
}) => {
	await signIn(page, { name: "Ada" });
	const made = attempt();
	const origin = new URL((await page.request.get("/api/me")).url()).origin;
	const approved = await page.request.post("/api/auth/app/approve", {
		headers: { Origin: origin },
		data: { challenge: made.challenge, device: DEVICE },
	});
	const { code } = await approved.json();
	const exchanged = await request.post("/api/auth/app/token", {
		data: { code, verifier: made.verifier },
	});
	const held = { Authorization: `Bearer ${(await exchanged.json()).token}` };
	expect((await request.get("/api/app/account", { headers: held })).status()).toBe(200);

	await page.goto("/account");
	const card = appCard(page);
	await expect(card.getByText(DEVICE, { exact: true })).toBeVisible();
	await expect(card.getByText(/^Signed in /)).toBeVisible();
	await expectAccessible(page);
	await card
		.getByRole("button", { name: `Sign out the Openware app on ${DEVICE}`, exact: true })
		.click();
	await expect(card.getByText("The Openware app is not signed in on any computer.")).toBeVisible();
	await expect(card.getByText(DEVICE, { exact: true })).toBeHidden();
	expect((await request.get("/api/app/account", { headers: held })).status()).toBe(401);
	await page.reload();
	await expect(
		appCard(page).getByText("The Openware app is not signed in on any computer."),
	).toBeVisible();
});

/** Creates an account with an address and a password by the accounts API, signed out again. */
async function createAccount(page: Page, name: string, email: string): Promise<void> {
	const origin = new URL((await page.request.get("/api/me")).url()).origin;
	const post = async (path: string, data: unknown) => {
		const response = await page.request.post(path, { headers: { Origin: origin }, data });
		expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
		return response.status() === 204 ? null : response.json();
	};
	const { codeId } = await post("/api/auth/email/sign-up", {
		displayName: name,
		email,
		password: PASSWORD,
	});
	let code = "";
	await expect(async () => {
		const mails = await page.request.get(
			`${FIXTURES}/mail/messages?to=${encodeURIComponent(email)}`,
		);
		code = /\b(\d{6})\b/.exec((await mails.json()).at(-1)?.text ?? "")?.[1] ?? "";
		expect(code).not.toBe("");
	}).toPass();
	await post("/api/auth/email/verify", { codeId, code });
	await post("/api/auth/logout", {});
}

test("a signed-out visitor signs in first, and Cancel signs the app in nowhere", async ({
	page,
}) => {
	const email = `app-${test.info().project.name}-${Date.now()}@example.com`;
	await createAccount(page, "Grace", email);
	const made = attempt();
	const app = await listen();
	try {
		await page.goto(link(app.port, made));
		await expect(page.getByRole("heading", { name: "Sign in to the Openware app" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeHidden();
		await expectAccessible(page);
		await page.getByLabel("Email address").fill(email);
		await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
		await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
		await expect(
			page.getByText(`The Openware app on ${DEVICE} will be signed in as Grace.`),
		).toBeVisible();

		await page.getByRole("button", { name: "Cancel" }).click();
		const answer = await app.arrived;
		expect(answer.get("error")).toBe("cancelled");
		expect(answer.get("state")).toBe(made.state);
		expect(answer.get("code")).toBeNull();

		await page.goto("/account");
		await expect(
			appCard(page).getByText("The Openware app is not signed in on any computer."),
		).toBeVisible();
	} finally {
		await app.close();
	}
});

test("a link the app did not make leads nowhere, and each ending has its page", async ({
	page,
}) => {
	await signIn(page, { name: "Ada" });
	const made = attempt();
	await page.goto(link(80, made));
	await expect(page.getByRole("heading", { name: "This sign-in link is not valid" })).toBeVisible();
	await expect(page.getByText("Start again from the Openware app.")).toBeVisible();
	await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeHidden();
	await expectAccessible(page);

	const endings = [
		["done", "The Openware app is signed in", "You can close this tab."],
		["cancelled", "Sign-in was cancelled", "Nothing changed."],
		["failed", "The Openware app could not be signed in", "Start again from the Openware app."],
	] as const;
	for (const [path, heading, text] of endings) {
		await page.goto(`/account/app/${path}`);
		await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
		await expect(page.getByRole("main").getByText(text)).toBeVisible();
		await expect(page).toHaveTitle("Sign in to the Openware app · Openware");
	}
	await page.getByRole("link", { name: "Go to your account" }).click();
	await expect(page.getByRole("heading", { name: "Account", exact: true, level: 1 })).toBeVisible();
});

test("a desktop window signs in through the browser, shows its account and signs out", async ({
	page,
	browser,
	baseURL,
}) => {
	// Two browsers and four accessibility scans take longer than one page does.
	test.slow();
	// The window: the shell with the mark the program leaves, and the windows it asks for kept.
	await page.addInitScript(() => {
		const shown = window as unknown as { openwareWindow: unknown; asked: string[] };
		shown.openwareWindow = Object.freeze({ app: "example", version: "0.1.0", token: "c0ffee" });
		shown.asked = [];
		window.open = (address) => {
			shown.asked.push(String(address));
			return null;
		};
	});
	// The program: it says which website the window belongs to, and takes only requests that
	// carry the window's token. Here the website itself answers /api, as the program passes it on.
	await page.route("**/window/**", (route) =>
		route.fulfill({
			json: {
				app: "example",
				name: "Example",
				version: "0.1.0",
				site: baseURL,
				channel: "stable",
				channels: ["stable"],
				updates: { supported: false, state: "idle", checked: false },
			},
		}),
	);
	const unmarked: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		const toProgram = pathname.startsWith("/api/") || pathname.startsWith("/window/");
		if (toProgram && request.headers()["x-openware-window"] !== "c0ffee") unmarked.push(pathname);
	});
	const asked = () => page.evaluate(() => (window as unknown as { asked: string[] }).asked);
	await page.goto("/account");
	await expect(page).toHaveURL(/\/t\/example$/);
	const bar = page.getByRole("banner");
	await expect(bar.getByRole("button", { name: "Search" })).toHaveCount(0);
	await bar.getByRole("link", { name: "Details" }).click();
	expect(await asked()).toEqual([`${baseURL}/apps/example`]);
	await expect(page).toHaveURL(/\/t\/example$/);

	await bar.getByRole("button", { name: "About" }).click();
	const about = page.getByRole("dialog", { name: "About Example" });
	await expect(about.getByText("Version 0.1.0")).toBeVisible();
	await expect(about.getByText("Updates are not available in this build.")).toBeVisible();
	await expectAccessible(page);
	await about.getByRole("button", { name: "Close" }).last().click();
	await expect(about).toBeHidden();

	await bar.getByRole("button", { name: "Sign in", exact: true }).click();
	const dialog = page.getByRole("dialog", { name: "Finish signing in in your browser" });
	await expect(dialog.getByText("Waiting for your browser...")).toBeVisible();
	await expectAccessible(page);
	const link = new URL((await asked()).at(-1) ?? "");
	expect(link.pathname).toBe("/account/app");
	expect(link.searchParams.get("app")).toBe("example");

	// The program: it listens on this computer and completes the address for the system browser.
	const state = randomBytes(16).toString("hex");
	const app = await listen();
	const context = await browser.newContext();
	try {
		const system = await context.newPage();
		await signIn(system, { name: "Ada" });
		link.searchParams.set("port", String(app.port));
		link.searchParams.set("state", state);
		link.searchParams.set("device", DEVICE);
		await system.goto(`${link.pathname}${link.search}`);
		await expect(system.getByRole("heading", { name: "Sign in to Example" })).toBeVisible();
		await expect(system.getByText(`Example on ${DEVICE} will be signed in as Ada.`)).toBeVisible();
		await expect(system).toHaveTitle("Sign in to Example · Openware");
		await expectAccessible(system);
		await system.getByRole("button", { name: "Continue", exact: true }).click();
		const answer = await app.arrived;
		expect(answer.get("state")).toBe(state);
		const code = answer.get("code") ?? "";

		// A window's code is worth nothing to the Openware app, which would keep the session in a file.
		const made = attempt();
		const approved = await system.request.post("/api/auth/app/approve", {
			headers: { Origin: baseURL ?? "" },
			data: { challenge: made.challenge, device: DEVICE, app: "example" },
		});
		const refused = await system.request.post("/api/auth/app/token", {
			data: { code: (await approved.json()).code, verifier: made.verifier },
		});
		expect(refused.status()).toBe(400);

		await system.goto("/account/app/return");
		await expect(system.getByRole("heading", { name: "Go back to the app" })).toBeVisible();
		await expect(
			system.getByText("Return to the app's window to finish signing in. You can close this tab."),
		).toBeVisible();
		await expectAccessible(system);

		await page.evaluate((handed) => {
			window.dispatchEvent(
				new CustomEvent("openware-window-sign-in", { detail: { code: handed } }),
			);
		}, code);
	} finally {
		await context.close();
		await app.close();
	}
	await expect(dialog).toBeHidden();
	expect((await (await page.request.get("/api/me")).json()).user.displayName).toBe("Ada");

	const menu = bar.getByRole("button", { name: "Account: Ada" });
	await menu.click();
	await expect(bar.getByText("Free plan")).toBeVisible();
	await expectAccessible(page);
	await bar.getByRole("link", { name: "Manage account" }).click();
	expect((await asked()).at(-1)).toBe(`${baseURL}/account`);
	await expect(page).toHaveURL(/\/t\/example$/);

	await menu.click();
	await bar.getByRole("button", { name: "Sign out" }).click();
	await expect(bar.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
	expect((await (await page.request.get("/api/me")).json()).user).toBeNull();
	expect(unmarked).toEqual([]);
});

test("the Openware app itself signs in through the browser, reads its account and signs out", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(!existsSync(PROGRAM), "needs the debug build of apps/desktop");
	await signIn(page, { name: "Ada" });
	const home = testInfo.outputPath("openware-app");
	const run = openwareApp(home, baseURL ?? "");

	let opened: (address: string) => void = () => {};
	const address = new Promise<string>((found) => {
		opened = found;
	});
	const signedIn = run(["sign-in"], (out) => {
		const line = out.split("\n").find((text) => text.startsWith(`${baseURL}/account/app?`));
		if (line !== undefined && out.endsWith("\n")) opened(line.trim());
	});
	await page.goto(await address);
	await expect(
		page.getByText(`The Openware app on ${hostname()} will be signed in as Ada.`),
	).toBeVisible();
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await expect(page).toHaveURL(/\/account\/app\/done$/);
	await expect(page.getByRole("heading", { name: "The Openware app is signed in" })).toBeVisible();
	const ended = await signedIn;
	expect(ended.code, ended.out).toBe(0);
	expect(statSync(join(home, "state", "account.json")).mode & 0o777).toBe(0o600);

	const account = await run(["account", "--json"]);
	expect(account.code, account.out).toBe(0);
	expect(JSON.parse(account.out).user).toMatchObject({ displayName: "Ada", plan: "free" });

	await page.goto("/account");
	await expect(appCard(page).getByText(hostname(), { exact: true })).toBeVisible();

	expect((await run(["sign-out"])).code).toBe(0);
	expect((await run(["account"])).code, "nobody is signed in").toBe(1);
	expect(existsSync(join(home, "state", "account.json"))).toBe(false);
	await page.reload();
	await expect(
		appCard(page).getByText("The Openware app is not signed in on any computer."),
	).toBeVisible();
});
