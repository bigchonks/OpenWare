import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { signIn } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";
import {
	DesktopWindow,
	OPENWARE,
	packaged,
	ready,
	removePackaged,
	SHELL_ORIGIN,
	SLOW,
	VERSION,
} from "./window-driver.ts";

// The Openware app (apps/desktop), a launcher: it installs apps and starts them in their own
// windows, where its assistant works too. It is packaged in its debug build and opened in
// WebKitGTK in a display of its own. The app is the Notes fixture (tests/security/tools/notes),
// from a website of the test's that passes accounts on to the local stack.
//
//   cargo build --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
//
// It runs where that build and the one of apps/window are, with what window-driver.ts needs.

const APP = "notes";
const RELEASES = "http://127.0.0.1:4176";

/** Passes a request on to the stack, as its own shell would send it. */
async function passOn(stack: string, request: IncomingMessage, answer: ServerResponse) {
	const body: Buffer[] = [];
	for await (const part of request) body.push(part as Buffer);
	const headers = new Headers({ Origin: stack });
	for (const name of ["authorization", "content-type", "accept"]) {
		const value = request.headers[name];
		if (typeof value === "string") headers.set(name, value);
	}
	const bodiless = request.method === "GET" || request.method === "HEAD";
	const given = await fetch(`${stack}${request.url}`, {
		method: request.method ?? "GET",
		headers,
		...(bodiless ? {} : { body: Buffer.concat(body) }),
	});
	answer.statusCode = given.status;
	answer.setHeader("Content-Type", given.headers.get("Content-Type") ?? "application/json");
	answer.end(Buffer.from(await given.arrayBuffer()));
}

/** A website with one signed app, which the test can take away. */
async function appSite(program: Buffer, stack: string) {
	const { publicKey, privateKey } = generateKeyPairSync("ed25519");
	const sha256 = createHash("sha256").update(program).digest("hex");
	const message = `openware-update-v1\n${APP}\n${VERSION}\nlinux\nx86_64\n${sha256}\n`;
	const signature = sign(null, Buffer.from(message), privateKey).toString("hex");
	const server: Server = createServer((request, answer) => {
		const site = `http://${request.headers.host}`;
		if (request.url === "/app.bin") {
			answer.end(program);
		} else if (request.url === "/releases/apps.json") {
			const download = { os: "linux", arch: "x86_64", size: program.length, sha256, signature };
			const app = {
				id: APP,
				name: "Notes",
				version: VERSION,
				description: "Holds one note.",
				project: "notes",
				page: `${site}/apps/${APP}`,
				open: `${site}/t/${APP}`,
				opens: [".txt"],
				changes: [],
				downloads: [{ ...download, url: `${site}/app.bin` }],
			};
			answer.setHeader("Content-Type", "application/json");
			answer.end(JSON.stringify({ environment: "production", apps: [app] }));
		} else if (request.url?.startsWith("/api/") === true) {
			passOn(stack, request, answer).catch(() => answer.destroy());
		} else {
			answer.statusCode = 404;
			answer.end("{}");
		}
	});
	await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
	const { port } = server.address() as AddressInfo;
	const key = publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
	const close = () => {
		server.closeAllConnections();
		server.close();
	};
	return { site: `http://127.0.0.1:${port}`, key, close };
}

/** Types into the assistant's field and sends it, as a person does. */
async function ask(window: DesktopWindow, text: string): Promise<void> {
	await window.run(
		"const [text] = arguments; const field = document.querySelector('.composer textarea');" +
			"field.value = text; field.dispatchEvent(new InputEvent('input', { bubbles: true }));" +
			"field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));",
		text,
	);
}

/** Approves the sign-in in the person's browser, on the stack, which has the site's pages. */
async function approve(page: Page, window: DesktopWindow, stack: string): Promise<void> {
	await expect.poll(() => window.handed().length, { timeout: SLOW }).toBeGreaterThan(0);
	const asked = new URL(window.handed().at(-1) ?? "");
	await page.goto(`${stack}${asked.pathname}${asked.search}`);
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await expect(page.getByText("will be signed in as")).toHaveCount(0);
}

test.describe("the Openware app", () => {
	test.describe.configure({ mode: "serial", timeout: 400_000 });
	test.skip(!ready([OPENWARE, APP]), "needs the debug builds of apps/desktop and apps/window");
	test.skip(({ browserName }) => browserName !== "chromium", "one browser is enough");

	let desktop: DesktopWindow | undefined;
	test.afterEach(async () => {
		await desktop?.close();
		desktop = undefined;
	});
	test.afterAll(removePackaged);

	const shows = (text: string | RegExp, timeout = SLOW) =>
		expect.poll(() => desktop?.text(), { timeout }).toMatch(text);
	// A debug build is a large download, and starts slowly.
	const LONG = 5 * SLOW;

	test("the assistant installs an app, opens its window and works in it", async ({
		page,
		baseURL,
		request,
	}, testInfo) => {
		const saved = await request.put(`${RELEASES}/admin/assistant`, {
			headers: { Authorization: "Bearer local-admin" },
			data: {
				api: "openai",
				url: "http://127.0.0.1:4179/model",
				model: "test-model",
				api_key: "test-model-key",
				settings: {},
				prices: { input: 3, cached: 0.06, output: 12 },
			},
		});
		expect(await saved.text()).toContain('"configured":true');
		await signIn(page, { name: "Ada" });
		const source = await appSite(readFileSync(packaged(APP)), String(baseURL));
		const home = testInfo.outputPath("home");
		const apps = join(home, "apps");
		try {
			desktop = await DesktopWindow.open(home, {
				app: OPENWARE,
				site: source.site,
				settings: { public_key: source.key },
				env: { OPENWARE_APPS_HOME: apps, OPENWARE_MENU_HOME: join(home, "menu") },
			});
			await shows("Install your first app");
			expect(await desktop.url()).toBe(`${SHELL_ORIGIN}/`);
			await desktop.click("Sign in");
			await approve(page, desktop, String(baseURL));
			await expect
				.poll(
					() => desktop?.run("return document.querySelector('.rail__account button')?.title ?? ''"),
					{ timeout: SLOW },
				)
				.toContain("500 of 500 credits left");

			await ask(desktop, "I need a document with a paragraph about snakes");
			await shows("Install Notes?");
			expect(existsSync(join(apps, APP))).toBe(false);
			await desktop.click("Allow");
			await shows("I wrote a note about snakes.", LONG);
			// It wrote in the app's own window, and the launcher shows that the app is open.
			expect(desktop.shows(APP)).toBe(true);
			expect(await desktop.run("return document.querySelectorAll('iframe').length")).toBe(0);
			await shows("Open now");

			// The note is the assistant's own, so clearing it needs no question.
			await ask(desktop, "Now clear it");
			await shows("Cleared.", LONG);

			// The program holds the sign-in, and ending it on the website ends it here.
			expect(await desktop.run("return document.cookie")).toBe("");
			await page.goto("/account");
			await page.getByRole("button", { name: /^Sign out the Openware app on/ }).click();
			await expect(
				page.getByText("The Openware app is not signed in on any computer."),
			).toBeVisible();
			await desktop.run("location.reload()");
			await expect
				.poll(() => existsSync(join(home, "state", "account.json")), { timeout: SLOW })
				.toBe(false);
			await expect
				.poll(
					() => desktop?.run("return document.querySelector('[aria-label=\"Sign in\"]') !== null"),
					{ timeout: SLOW },
				)
				.toBe(true);
		} finally {
			await desktop?.close();
			desktop = undefined;
			source.close();
		}
	});

	test("installs an app, starts it without the website, and uninstalls it", async ({
		baseURL,
	}, testInfo) => {
		const source = await appSite(readFileSync(packaged(APP)), String(baseURL));
		const home = testInfo.outputPath("home");
		const apps = join(home, "apps");
		const options = {
			app: OPENWARE,
			site: source.site,
			settings: { public_key: source.key },
			env: { OPENWARE_APPS_HOME: apps, OPENWARE_MENU_HOME: join(home, "menu") },
		};
		try {
			desktop = await DesktopWindow.open(home, options);
			await desktop.click("Install your first app");
			await shows("Holds one note.");
			await desktop.click("Install Notes");
			await shows("Installed", LONG);
			await desktop.click("Home");
			await expect
				.poll(() => desktop?.run("return document.querySelectorAll('.quick-app').length"))
				.toBe(1);
			expect(existsSync(join(apps, APP, APP))).toBe(true);
			expect(existsSync(join(home, "menu", `openware-${APP}.desktop`))).toBe(true);
			await desktop.close();
		} finally {
			source.close();
		}

		desktop = await DesktopWindow.open(home, options);
		await desktop.click("Apps");
		await shows("Installed apps still open.");
		await desktop.click("Home");
		await desktop.run("document.querySelector('.quick-app__open').click()");
		await expect.poll(() => desktop?.shows(APP), { timeout: LONG }).toBe(true);
		await shows("Open now");

		await desktop.run(
			"document.querySelector('.quick-app').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))",
		);
		await desktop.click("Uninstall");
		await shows("Uninstall Notes?");
		await desktop.run("document.querySelector('dialog .modal__confirm').click()");
		await expect.poll(() => existsSync(join(apps, APP)), { timeout: SLOW }).toBe(false);
	});
});
