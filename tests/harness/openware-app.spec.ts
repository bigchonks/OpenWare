import { createHash, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { input, NativeApp, removeHome, setWaitTimeout } from "@openware/e2e/native";
import { test as base, expect } from "@playwright/test";
import { reach } from "./interface-native-support.ts";

// The check of the Openware app's window (apps/desktop): the real program is opened in a desktop
// session against a platform of the test's own, and used through the accessibility interface as a
// person uses it. OPENWARE_NATIVE_APP names its debug build, which reads the test settings, and the
// stand-in program the tests install is beside it:
//
//   cargo build --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
//   OPENWARE_NATIVE_APP=$PWD/target/native/debug/openware-desktop OPENWARE_BROWSERS=native \
//     OPENWARE_FILES=tests/harness/openware-app.spec.ts OPENWARE_REPORT=/tmp/openware-app.json \
//     bash tests/harness/native-session.sh -- pnpm exec playwright test -c tests/harness/playwright.config.ts

const WAVE = "wave-editor";
const PDF = "pdf-toolkit";
/** The version of the browser app, which is also that of its desktop version. */
const PDF_VERSION = "0.1.3";
const SLOW = 30_000;

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/** A platform on this computer: the catalog, the Openware app's own feed, signed downloads and accounts. */
class Platform {
	private readonly files = new Map<string, Buffer>();
	private readonly accounts = new Map<string, { status: number; body: string }>();
	private readonly bearers: { route: string; authorization: string }[] = [];
	private readonly key: KeyObject;
	readonly publicKey: string;
	readonly url: string;

	private constructor(server: Server) {
		const pair = generateKeyPairSync("ed25519");
		this.key = pair.privateKey;
		const raw = pair.publicKey.export({ format: "jwk" }).x ?? "";
		this.publicKey = hex(Buffer.from(raw, "base64url"));
		this.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		server.on("request", (request, response) => {
			const route = `${request.method} ${request.url}`;
			const account = this.accounts.get(route);
			if (account !== undefined) {
				this.bearers.push({ route, authorization: request.headers.authorization ?? "" });
				response.writeHead(account.status, { "Content-Type": "application/json" });
				response.end(account.body);
				return;
			}
			const body = this.files.get(request.url ?? "");
			response.writeHead(body === undefined ? 404 : 200);
			response.end(body ?? "{}");
		});
	}

	static async start(): Promise<{ platform: Platform; server: Server }> {
		const server = createServer();
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		return { platform: new Platform(server), server };
	}

	/** Answers a route of the accounts service, such as `GET /api/app/account`, from now on. */
	answer(route: string, status: number, body?: unknown): void {
		this.accounts.set(route, { status, body: body === undefined ? "" : JSON.stringify(body) });
	}

	/** The Authorization header of each request the route got, oldest first. */
	authorizations(route: string): string[] {
		return this.bearers
			.filter((asked) => asked.route === route)
			.map((asked) => asked.authorization);
	}

	private download(id: string, version: string, bytes: Buffer) {
		const sha256 = createHash("sha256").update(bytes).digest("hex");
		const message = `openware-update-v1\n${id}\n${version}\nlinux\nx86_64\n${sha256}\n`;
		const path = `/${id}-${version}`;
		this.files.set(path, bytes);
		return {
			os: "linux",
			arch: "x86_64",
			url: `${this.url}${path}`,
			size: bytes.length,
			sha256,
			signature: hex(sign(null, Buffer.from(message), this.key)),
		};
	}

	/**
	 * Offers the wave editor at `version`, whose program is `bytes`, beside a browser app whose
	 * desktop version, the app in a window of its own, is the program `window`.
	 */
	offer(version: string, bytes: Buffer, window: Buffer): void {
		const page = (id: string) => `${this.url}/apps/${id}`;
		const wave = {
			id: WAVE,
			name: "Wave editor",
			description: "Edits sound.",
			project: "audio",
			version,
			page: page(WAVE),
			changes: [{ version, date: "2026-11-14T18:35:20+00:00", added: ["Fades"], fixed: [] }],
			downloads: [this.download(WAVE, version, bytes)],
		};
		const pdf = {
			id: "pdf-toolkit",
			name: "PDF toolkit",
			description: "Works on PDF files.",
			project: "pdf-toolkit",
			version: PDF_VERSION,
			page: page("pdf-toolkit"),
			open: `${this.url}/t/pdf-toolkit`,
			changes: [],
			downloads: [this.download(PDF, PDF_VERSION, window)],
		};
		const catalog = { environment: "production", apps: [wave, pdf] };
		this.files.set("/releases/apps.json", Buffer.from(JSON.stringify(catalog)));
		const own = {
			id: "openware",
			version: "0.1.4",
			page: page("openware"),
			changes: [],
			downloads: [],
		};
		this.files.set("/releases/apps/openware.json", Buffer.from(JSON.stringify(own)));
	}
}

interface Shared {
	app: NativeApp;
	platform: Platform;
	/** The program the platform offers as the wave editor. */
	program: Buffer;
	/** Where the Openware app keeps the wave editor, and its entry in the application menu. */
	installed: string;
	entry: string;
	/** The folder of the browser app's desktop version, and its entry in the application menu. */
	windowFolder: string;
	windowEntry: string;
	/** The file in which an opened stand-in notes its path. */
	started: string;
}

const test = base.extend<object, { shared: Shared }>({
	shared: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern.
		async ({}, use) => {
			setWaitTimeout();
			const binary = process.env.OPENWARE_NATIVE_APP ?? "";
			const program = readFileSync(join(dirname(binary), "stand-in"));
			const folder = mkdtempSync(join(tmpdir(), "openware-app-"));
			const { platform, server } = await Platform.start();
			platform.offer("0.2.1", program, program);
			const started = join(folder, "started");
			const settings = join(folder, "settings.json");
			writeFileSync(
				settings,
				JSON.stringify({
					version: "0.1.0",
					stable: platform.url,
					preview: "",
					public_key: platform.publicKey,
					target: join(folder, "own-update"),
				}),
			);
			let app: NativeApp | undefined;
			try {
				app = await NativeApp.launch({
					env: {
						OPENWARE_UPDATE_TEST: settings,
						STAND_IN_VERSION: "0.2.1",
						STAND_IN_STARTED: started,
					},
				});
				const data = join(app.home, ".local/share");
				await use({
					app,
					platform,
					program,
					installed: join(data, "openware/apps", WAVE, WAVE),
					entry: join(data, "applications", `openware-${WAVE}.desktop`),
					windowFolder: join(data, "openware/apps", PDF),
					windowEntry: join(data, "applications", `openware-${PDF}.desktop`),
					started,
				});
			} finally {
				if (app !== undefined) {
					await app.kill().catch(() => undefined);
					await removeHome(app.home).catch(() => undefined);
				}
				server.close();
				await rm(folder, { recursive: true, force: true }).catch(() => undefined);
			}
		},
		{ scope: "worker" },
	],
});

test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
	await input.press("Escape");
});

const row = (app: NativeApp, name: string) => app.getByRole("group", { name });
/** The apps listed, by name. Panels that group nothing a person names have no name. */
const rowsOf = async (app: NativeApp) =>
	(await app.getByRole("group").names()).filter((name) => name !== "");
const action = (app: NativeApp, name: string, button: string) =>
	row(app, name).getByRole("button", { name: button });

test("lists the platform's apps, where each stands and its own update", async ({ shared }) => {
	const { app } = shared;
	await action(app, "Wave editor", "Install").waitFor("attached", SLOW);
	await action(app, "PDF toolkit", "Open").waitFor("attached");
	// A browser app opens in the browser, and can be installed as a desktop app beside.
	await action(app, "PDF toolkit", "Install").waitFor("attached", SLOW);
	expect(await rowsOf(app)).toEqual(["Wave editor", "PDF toolkit"]);
	await expect.poll(() => app.getByRole("status", { name: "Status" }).text()).toContain("Stable");
	expect(await app.getByRole("status", { name: "Openware update" }).text()).toBe(
		"Openware 0.1.4 is available.",
	);
	await app.getByRole("button", { name: "Open Download Page" }).waitFor("attached");
});

test("installs a desktop app into the apps folder and the application menu", async ({ shared }) => {
	const { app, program, installed, entry } = shared;
	await action(app, "Wave editor", "Install").click();
	await action(app, "Wave editor", "Open").waitFor("attached", SLOW);
	expect(readFileSync(installed).equals(program)).toBe(true);
	expect(readFileSync(entry, "utf8")).toContain("Name=Wave editor\n");
	await action(app, "Wave editor", "Install").waitFor("detached");
});

test("installs a browser app as a desktop app and opens it in its window", async ({ shared }) => {
	const { app, program, windowFolder, windowEntry, started } = shared;
	await action(app, "PDF toolkit", "Install").click();
	// The menu entry is written last, so it says when the install is done.
	await expect.poll(() => existsSync(windowEntry), { timeout: SLOW }).toBe(true);
	await action(app, "PDF toolkit", "Install").waitFor("detached", SLOW);
	const window = join(windowFolder, PDF);
	expect(readFileSync(window).equals(program)).toBe(true);
	// The program was told the channel the Openware app follows.
	expect(readFileSync(join(windowFolder, "channel"), "utf8")).toBe("stable");
	const entry = readFileSync(windowEntry, "utf8");
	expect(entry).toContain("Name=PDF toolkit\n");
	expect(entry).toContain(`Icon=${join(windowFolder, "icon.png")}\n`);
	expect(entry).toContain(`StartupWMClass=openware-${PDF}\n`);

	expect(existsSync(started)).toBe(false);
	await action(app, "PDF toolkit", "Open").click();
	await expect
		.poll(() => (existsSync(started) ? readFileSync(started, "utf8").trim() : ""), {
			timeout: SLOW,
		})
		.toBe(window);
	await app.getByRole("button", { name: "More actions for PDF toolkit" }).click();
	await app.getByRole("menuitem", { name: "Open in Browser" }).waitFor("attached");
	await app.getByRole("menuitem", { name: "Uninstall" }).waitFor("attached");
});

test("the sections and the search narrow the list", async ({ shared }) => {
	const { app } = shared;
	const rows = () => rowsOf(app);
	await app.getByRole("option", { name: "Installed" }).click();
	await expect.poll(rows).toEqual(["Wave editor", "PDF toolkit"]);
	await app.getByRole("option", { name: "Desktop apps" }).click();
	await expect.poll(rows).toEqual(["Wave editor"]);
	await app.getByRole("option", { name: "Browser apps" }).click();
	await expect.poll(rows).toEqual(["PDF toolkit"]);
	await app.getByRole("option", { name: "All apps" }).click();
	await expect.poll(rows).toEqual(["Wave editor", "PDF toolkit"]);
	const search = app.getByRole("textbox", { name: "Search apps" });
	await search.fill("pdf");
	await expect.poll(rows).toEqual(["PDF toolkit"]);
	await search.fill("sound");
	await expect.poll(rows).toEqual(["Wave editor"]);
	// A well-known program finds the apps for the same work, also with a typing mistake.
	await search.fill("audacity");
	await expect.poll(rows).toEqual(["Wave editor"]);
	await search.fill("free alternative to acrobt");
	await expect.poll(rows).toEqual(["PDF toolkit"]);
	await search.fill("photoshop");
	await expect.poll(rows).toEqual([]);
	await search.click();
	await input.press("ControlOrMeta+A");
	await input.press("BackSpace");
	await expect.poll(rows).toEqual(["Wave editor", "PDF toolkit"]);
});

test("the preferences open from the side and offer no theme", async ({ shared }) => {
	const { app } = shared;
	await app.getByRole("button", { name: "Preferences" }).click();
	const preferences = app.getByRole("dialog", { name: "Preferences" });
	await preferences.getByRole("combobox", { name: "Channel" }).waitFor("attached");
	expect(await preferences.getByRole("combobox").names()).toEqual(["Language", "Channel"]);
	// Escape closes the window the keyboard focus is in.
	await preferences.getByRole("checkbox").focus();
	await input.press("Escape");
	await preferences.waitFor("detached");
});

test("offers a newer version after a check and installs it", async ({ shared }) => {
	const { app, platform, program, installed } = shared;
	const newer = Buffer.concat([program, Buffer.from("0.2.2")]);
	platform.offer("0.2.2", newer, program);
	const check = { role: "menuitem", name: "Check for Updates", menu: ["File"] };
	await (await reach(app, check)).click();
	await action(app, "Wave editor", "Update").waitFor("attached", SLOW);
	await app.getByRole("option", { name: "Updates (1)" }).waitFor("attached");
	await action(app, "Wave editor", "Update").click();
	// The button gives way to the download's progress, so the program on disk says when it is done.
	await expect.poll(() => readFileSync(installed).equals(newer), { timeout: SLOW }).toBe(true);
	await action(app, "Wave editor", "Update").waitFor("detached", SLOW);
	await app.getByRole("option", { name: "Updates" }).waitFor("attached");
});

test("shows an app's versions and what each brought", async ({ shared }) => {
	const { app } = shared;
	await app.getByRole("button", { name: "More actions for Wave editor" }).click();
	await app.getByRole("menuitem", { name: "Details" }).click();
	const details = app.getByRole("dialog", { name: "Wave editor" });
	await details.waitFor("attached");
	await details.getByRole("button", { name: "Close" }).click();
	await details.waitFor("detached");
});

test("signs in through the browser, shows the account and signs out", async ({ shared }) => {
	const { app, platform } = shared;
	const user = { id: "u1", displayName: "Grace Hopper", plan: "free" };
	platform.answer("POST /api/auth/app/token", 200, { token: "tok-1", user });
	platform.answer("GET /api/app/account", 200, { user, email: "grace@example.com" });
	platform.answer("POST /api/app/sign-out", 204);
	const signIn = app.getByRole("button", { name: "Sign In" });
	const waiting = app.getByRole("dialog", { name: "Finish signing in in your browser" });
	const link = async () =>
		new URL(await waiting.getByRole("textbox", { name: "Sign-in link" }).text());

	// Cancel ends the wait, and the next sign-in is one of its own.
	await signIn.click();
	const first = await link();
	expect(`${first.origin}${first.pathname}`).toBe(`${platform.url}/account/app`);
	await waiting.getByRole("button", { name: "Cancel" }).click();
	await waiting.waitFor("detached");

	await signIn.click();
	const second = await link();
	expect(second.searchParams.get("state")).not.toBe(first.searchParams.get("state"));
	// The browser's part: the website sends it back to the app with a code.
	const port = second.searchParams.get("port");
	const state = second.searchParams.get("state");
	const back = await fetch(`http://127.0.0.1:${port}/?code=the-code&state=${state}`, {
		redirect: "manual",
	});
	expect(back.status).toBe(302);
	expect(back.headers.get("location")).toBe(`${platform.url}/account/app/done`);
	await waiting.waitFor("detached", SLOW);
	const options = app.getByRole("button", { name: "Account options for Grace Hopper" });
	await options.waitFor("attached", SLOW);
	await app.getByRole("region", { name: "Account" }).waitFor("attached");
	await signIn.waitFor("detached");
	// The apps are still the window's only groups.
	expect(await rowsOf(app)).toEqual(["Wave editor", "PDF toolkit"]);

	await options.click();
	await app.getByRole("menuitem", { name: "Sign Out" }).click();
	await signIn.waitFor("attached", SLOW);
	await expect
		.poll(() => platform.authorizations("POST /api/app/sign-out"))
		.toEqual(["Bearer tok-1"]);
});

test("removes an app after asking, with its folder and its menu entry", async ({ shared }) => {
	const { app, installed, entry } = shared;
	await app.getByRole("button", { name: "More actions for Wave editor" }).click();
	await app.getByRole("menuitem", { name: "Uninstall" }).click();
	const asked = app.getByRole("dialog", { name: "Uninstall Wave editor?" });
	await asked.getByRole("button", { name: "Cancel" }).click();
	await asked.waitFor("detached");
	expect(existsSync(installed)).toBe(true);

	await app.getByRole("button", { name: "More actions for Wave editor" }).click();
	await app.getByRole("menuitem", { name: "Uninstall" }).click();
	await asked.getByRole("button", { name: "Uninstall" }).click();
	await action(app, "Wave editor", "Install").waitFor("attached", SLOW);
	expect(existsSync(dirname(installed))).toBe(false);
	expect(existsSync(entry)).toBe(false);
});

test("removes a browser app's desktop version, after which it opens in the browser again", async ({
	shared,
}) => {
	const { app, windowFolder, windowEntry } = shared;
	await app.getByRole("button", { name: "More actions for PDF toolkit" }).click();
	await app.getByRole("menuitem", { name: "Uninstall" }).click();
	const asked = app.getByRole("dialog", { name: "Uninstall PDF toolkit?" });
	await asked.getByRole("button", { name: "Uninstall" }).click();
	await action(app, "PDF toolkit", "Install").waitFor("attached", SLOW);
	await action(app, "PDF toolkit", "Open").waitFor("attached");
	expect(existsSync(windowFolder)).toBe(false);
	expect(existsSync(windowEntry)).toBe(false);
});
