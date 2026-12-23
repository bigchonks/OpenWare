import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { signIn } from "@openware/e2e";
import { expect, test } from "@playwright/test";

// The desktop version of a browser app (apps/window): the test packages a built tool in the
// program's debug build, as scripts/window-package.sh does, and opens it in WebKitGTK in a display
// of its own. The app comes from the program's own file, so most tests need no platform. The
// test's browser is the person's own browser, where they sign in.
//
//   cargo build --config apps/window/.cargo/config.toml --offline --manifest-path apps/window/Cargo.toml
//
// It runs where that debug build, WebKitWebDriver, xvfb-run, openbox and xdotool are, and the
// tool and the shell are built. OPENWARE_WINDOW_SHELL names a built shell other than apps/shell/dist.
const RUNTIME = process.env.OPENWARE_WINDOW ?? resolve("target/window/debug/openware-window");
const APP = "pdf-toolkit";
const VERSION = "0.1.0";
const SHELL_ORIGIN = "openware://localhost";
const TOOL_ORIGIN = "openwaretool://localhost";
const HOME_PAGE = `${SHELL_ORIGIN}/t/${APP}`;
/** A built tool that opens and saves files through Openware, for the files between apps. */
const FILES_APP = "example";
const has = (tool: string) => spawnSync("which", [tool]).status === 0;
const READY =
	existsSync(RUNTIME) &&
	[APP, FILES_APP].every((tool) => existsSync(resolve(`tools/${tool}/dist/index.html`))) &&
	["WebKitWebDriver", "xvfb-run", "openbox", "xdotool"].every(has);
const SLOW = 30_000;

let packagedIn: string | undefined;

/** The program with the app after it: made once for each app, as packaging makes a download. */
function packaged(app = APP): string {
	packagedIn ??= mkdtempSync(join(tmpdir(), "openware-window-"));
	const folder = packagedIn;
	const file = join(folder, app);
	if (existsSync(file)) return file;
	const bundle = join(folder, `${app}.bundle`);
	const shell = process.env.OPENWARE_WINDOW_SHELL;
	const made = spawnSync(
		"node",
		[
			resolve("services/platform/src/local/window-bundle-cli.ts"),
			...["--tool", app, "--system", "linux", "--version", VERSION, "--out", bundle],
			...(shell === undefined ? [] : ["--shell", shell]),
		],
		{ encoding: "utf8" },
	);
	expect(made.status, made.stderr).toBe(0);
	writeFileSync(file, Buffer.concat([readFileSync(RUNTIME), readFileSync(bundle)]), {
		mode: 0o755,
	});
	return file;
}

const freePort = () =>
	new Promise<number>((found) => {
		const server = createServer();
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address() as AddressInfo;
			server.close(() => found(port));
		});
	});

interface Options {
	/** The website of the Stable channel. Without one the build knows no website. */
	site?: string;
	/** More of the program's test settings, such as the key that verifies updates. */
	settings?: Record<string, string>;
	/** The app in the program, the PDF toolkit unless another is named. */
	app?: string;
	/** What the program is started with: files for the app. */
	args?: string[];
	/** More of the program's environment. */
	env?: Record<string, string>;
}

/** Writes the settings a debug build reads in place of what packaging compiles in. */
function writeSettings(home: string, options: Options): string {
	mkdirSync(home, { recursive: true });
	const settings = join(home, "settings.json");
	writeFileSync(
		settings,
		JSON.stringify({ stable: options.site ?? "", preview: "", ...options.settings }),
	);
	return settings;
}

/** The window's program with its page, used through the driver. */
class DesktopWindow {
	private session = "";
	private readonly driver: ChildProcess;
	private readonly port: number;
	private env: NodeJS.ProcessEnv = {};
	private program = "";
	readonly home: string;
	readonly opened: string;
	readonly downloads: string;

	private constructor(driver: ChildProcess, port: number, home: string) {
		this.driver = driver;
		this.port = port;
		this.home = home;
		this.opened = join(home, "opened.txt");
		this.downloads = join(home, "downloads");
	}

	static async open(home: string, options: Options = {}): Promise<DesktopWindow> {
		mkdirSync(join(home, "downloads"), { recursive: true });
		const settings = writeSettings(home, options);
		const port = await freePort();
		const env = {
			...process.env,
			OPENWARE_UPDATE_TEST: settings,
			OPENWARE_AGENT_HOME: join(home, "state"),
			OPENWARE_LANGUAGE: "en",
			// The addresses the program hands to the browser are written here, and nothing opens.
			OPENWARE_WINDOW_OPENED: join(home, "opened.txt"),
			OPENWARE_WINDOW_DOWNLOADS: join(home, "downloads"),
			OPENWARE_WINDOW_AUTOMATION: "1",
			// The display has no graphics card.
			WEBKIT_DISABLE_COMPOSITING_MODE: "1",
			OPENWARE_TEST_DISPLAY: join(home, "display"),
			...options.env,
		};
		// The display has a window manager, so the test can close the window as a person does.
		const session = `openbox & echo "$DISPLAY" > "$OPENWARE_TEST_DISPLAY"; exec WebKitWebDriver --port=${port}`;
		const driver = spawn(
			"xvfb-run",
			["-a", "-f", join(home, "xauth"), "-s", "-screen 0 1600x1000x24", "sh", "-c", session],
			{ env, stdio: "ignore", detached: true },
		);
		const desktop = new DesktopWindow(driver, port, home);
		desktop.env = env;
		desktop.program = packaged(options.app);
		try {
			await expect(async () => {
				await desktop.call("GET", "/status");
			}).toPass({ timeout: SLOW });
			const made = (await desktop.call("POST", "/session", {
				capabilities: {
					alwaysMatch: {
						"webkitgtk:browserOptions": {
							binary: packaged(options.app),
							args: options.args ?? [],
						},
					},
				},
			})) as { sessionId: string };
			desktop.session = made.sessionId;
		} catch (error) {
			await desktop.close();
			throw error;
		}
		return desktop;
	}

	private async call(method: string, path: string, body?: unknown): Promise<unknown> {
		const init: RequestInit = { method, headers: { "Content-Type": "application/json" } };
		if (body !== undefined) init.body = JSON.stringify(body);
		const response = await fetch(`http://127.0.0.1:${this.port}${path}`, init);
		const answer = (await response.json()) as { value: unknown };
		if (!response.ok) throw new Error(`${method} ${path}: ${JSON.stringify(answer.value)}`);
		return answer.value;
	}

	/** Runs a script in the window's page, as the page's own script runs. */
	run<T>(script: string, ...args: unknown[]): Promise<T> {
		const path = `/session/${this.session}/execute/sync`;
		return this.call("POST", path, { script, args }) as Promise<T>;
	}

	/** Runs a script in the app's frame, as the app's own script runs. */
	async inFrame<T>(script: string, ...args: unknown[]): Promise<T> {
		await this.call("POST", `/session/${this.session}/frame`, { id: 0 });
		try {
			return await this.run<T>(script, ...args);
		} finally {
			await this.call("POST", `/session/${this.session}/frame`, { id: null });
		}
	}

	/** Asks the program from the shell's page, as the shell does: with the page's token. */
	ask(path: string, method = "GET", body?: unknown): Promise<{ status: number; body: unknown }> {
		return this.run(
			"const [path, method, body] = arguments;" +
				"return fetch(path, { method, body: body === null ? undefined : JSON.stringify(body)," +
				" headers: { 'X-Openware-Window': window.openwareWindow.token, 'Content-Type': 'application/json' } })" +
				".then(async (answer) => ({ status: answer.status, body: await answer.json() }));",
			path,
			method,
			body ?? null,
		);
	}

	url(): Promise<string> {
		return this.call("GET", `/session/${this.session}/url`) as Promise<string>;
	}

	/** The text the page shows, without the app's own frame. Empty while one page gives way to the next. */
	text(): Promise<string> {
		return this.run<string>("return document.body?.innerText ?? ''").catch(() => "");
	}

	/** Clicks the button or link with this name, as a person does. */
	async click(name: string): Promise<void> {
		const xpath = `//*[self::button or self::a][normalize-space(.)=${JSON.stringify(name)} or @aria-label=${JSON.stringify(name)} or @title=${JSON.stringify(name)}]`;
		const path = `/session/${this.session}/element`;
		let element: Record<string, string> = {};
		await expect(async () => {
			element = (await this.call("POST", path, { using: "xpath", value: xpath })) as Record<
				string,
				string
			>;
		}, `no button or link named ${name}`).toPass({ timeout: SLOW });
		const id = Object.values(element)[0];
		await this.call("POST", `/session/${this.session}/element/${id}/click`, {});
	}

	/** The addresses the program handed to the person's browser so far. */
	handed(): string[] {
		if (!existsSync(this.opened)) return [];
		return readFileSync(this.opened, "utf8").split("\n").filter(Boolean);
	}

	private get windowClass(): string {
		return `openware-${this.program.split("/").at(-1)}`;
	}

	/** Starts the app's program once more, in the window's display, and waits for it to end. */
	again(args: string[]): number | null {
		const env = {
			...this.env,
			DISPLAY: readFileSync(join(this.home, "display"), "utf8").trim(),
			XAUTHORITY: join(this.home, "xauth"),
		};
		return spawnSync(this.program, args, { env, timeout: SLOW }).status;
	}

	/** Clicks the button with this name inside the app's frame. */
	async clickInFrame(name: string): Promise<void> {
		await expect
			.poll(
				() =>
					this.inFrame<boolean>(
						"const [name] = arguments;" +
							"const button = [...document.querySelectorAll('button')].find(" +
							"(one) => one.textContent.trim() === name && !one.disabled);" +
							"button?.click(); return button !== undefined;",
						name,
					),
				{ timeout: SLOW },
			)
			.toBe(true);
	}

	/** The text the app shows in its frame. */
	frameText(): Promise<string> {
		return this.inFrame<string>("return document.body?.innerText ?? ''").catch(() => "");
	}

	/** Closes the window as a person does, and waits until the program has ended. */
	async shut(): Promise<void> {
		const env = {
			...process.env,
			DISPLAY: readFileSync(join(this.home, "display"), "utf8").trim(),
			XAUTHORITY: join(this.home, "xauth"),
		};
		const found = spawnSync(
			"xdotool",
			["search", "--onlyvisible", "--classname", this.windowClass],
			{
				env,
				encoding: "utf8",
			},
		);
		const [id] = found.stdout.trim().split("\n");
		expect(id, found.stderr).toMatch(/^[0-9]+$/);
		const closed = spawnSync("xdotool", ["windowactivate", "--sync", id ?? "", "key", "alt+F4"], {
			env,
			encoding: "utf8",
		});
		expect(closed.status, closed.stderr).toBe(0);
		const alive = () =>
			this.url().then(
				() => true,
				() => false,
			);
		await expect.poll(alive, { timeout: SLOW }).toBe(false);
		this.session = "";
	}

	async close(): Promise<void> {
		if (this.session !== "")
			await this.call("DELETE", `/session/${this.session}`).catch(() => undefined);
		const gone = new Promise((done) => this.driver.once("exit", done));
		try {
			if (this.driver.pid !== undefined) process.kill(-this.driver.pid, "SIGTERM");
		} catch {
			// The driver ended by itself.
		}
		await gone;
	}
}

/** Runs the program's command line and waits for it. */
function program(home: string, args: string[], file = packaged()) {
	const settings = writeSettings(home, {});
	return spawnSync(file, args, {
		env: {
			...process.env,
			OPENWARE_UPDATE_TEST: settings,
			OPENWARE_AGENT_HOME: join(home, "state"),
			OPENWARE_LANGUAGE: "en",
		},
		encoding: "utf8",
		timeout: SLOW,
	});
}

/** A website that has a newer version of the app, signed with a key of its own. */
async function updateSite(bytes: Buffer): Promise<{ server: Server; site: string; key: string }> {
	const { publicKey, privateKey } = generateKeyPairSync("ed25519");
	const sha = createHash("sha256").update(bytes).digest("hex");
	const message = `openware-update-v1\n${APP}\n9.9.9\nlinux\nx86_64\n${sha}\n`;
	const signature = sign(null, Buffer.from(message), privateKey).toString("hex");
	const server = createServer((request, answer) => {
		const site = `http://${request.headers.host}`;
		if (request.url === `/releases/apps/${APP}.json`) {
			answer.setHeader("Content-Type", "application/json");
			answer.end(
				JSON.stringify({
					id: APP,
					name: "PDF toolkit",
					version: "9.9.9",
					page: `${site}/apps/${APP}`,
					changes: [
						{
							version: "9.9.9",
							date: "2026-11-29T00:00:00Z",
							added: ["Rotating pages"],
							fixed: [],
						},
					],
					downloads: [
						{
							os: "linux",
							arch: "x86_64",
							url: `${site}/files/app.bin`,
							size: bytes.length,
							sha256: sha,
							signature,
						},
					],
				}),
			);
		} else if (request.url === "/files/app.bin") {
			answer.end(bytes);
		} else {
			answer.statusCode = 404;
			answer.end("{}");
		}
	});
	await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
	const { port } = server.address() as AddressInfo;
	const key = publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
	return { server, site: `http://127.0.0.1:${port}`, key };
}

test.describe("the desktop version of a browser app", () => {
	test.describe.configure({ mode: "serial", timeout: 120_000 });
	test.skip(!READY, "needs the debug build of apps/window, a built tool and a display of its own");
	// The window's engine is always WebKitGTK: one of the test's browsers plays the person's own.
	test.skip(({ browserName }) => browserName !== "chromium", "one browser is enough");

	let desktop: DesktopWindow | undefined;
	test.afterEach(async () => {
		await desktop?.close();
		desktop = undefined;
	});
	test.afterAll(() => {
		if (packagedIn !== undefined) rmSync(packagedIn, { recursive: true, force: true });
	});

	/** The window's page once the shell shows the app, with the app's frame connected. */
	async function shown(window: DesktopWindow, app = APP): Promise<void> {
		await expect
			.poll(() => window.run<number>("return document.querySelectorAll('iframe').length"), {
				timeout: SLOW,
			})
			.toBe(1);
		await expect.poll(() => window.text(), { timeout: SLOW }).not.toContain(`Opening`);
		expect(await window.url()).toBe(`${SHELL_ORIGIN}/t/${app}`);
	}

	test("runs the app from its own file, with no website at all", async ({ baseURL }, testInfo) => {
		desktop = await DesktopWindow.open(testInfo.outputPath("home"));
		await shown(desktop);
		const mark = await desktop.run<{ app: string; version: string; token: string }>(
			"return window.openwareWindow",
		);
		expect(mark).toEqual({
			app: APP,
			version: VERSION,
			token: expect.stringMatching(/^[0-9a-f]{32}$/),
		});
		expect(await desktop.run("return Object.isFrozen(window.openwareWindow)")).toBe(true);
		expect(await desktop.run("return [window.origin, isSecureContext]")).toEqual([
			SHELL_ORIGIN,
			true,
		]);

		// The release list is the program's: this app alone, with its files on the app's origin.
		const list = await desktop.run<{
			tools_origin: string;
			release: { tools: { id: string; version: string; build: string }[] };
		}>("return fetch('/releases/current.json').then((answer) => answer.json())");
		expect(list.tools_origin).toBe(TOOL_ORIGIN);
		expect(list.release.tools.map((tool) => [tool.id, tool.version])).toEqual([[APP, VERSION]]);
		const frame = await desktop.run<string[]>(
			"const frame = document.querySelector('iframe'); return [frame.src, frame.getAttribute('sandbox')]",
		);
		expect(frame).toEqual([
			`${TOOL_ORIGIN}/${list.release.tools[0]?.build}/`,
			"allow-scripts allow-downloads",
		]);

		// The app runs in its frame, apart from the shell, and cannot ask the program anything.
		const inside = await desktop.inFrame<[string, number, string, string]>(
			"return fetch('" +
				SHELL_ORIGIN +
				"/window/state').then((answer) => 'answered ' + answer.status, () => 'refused')" +
				".then((asked) => [window.origin, document.scripts.length, typeof window.openwareWindow, asked])",
		);
		expect(inside).toEqual(["null", 1, "undefined", "refused"]);

		// Only the shell's own requests are answered, and without a website accounts are unavailable.
		expect(await desktop.run("return fetch('/window/state').then((answer) => answer.status)")).toBe(
			403,
		);
		expect(await desktop.run("return fetch('/api/me').then((answer) => answer.status)")).toBe(403);
		expect(await desktop.ask("/api/me")).toEqual({
			status: 503,
			body: { error: { code: "UNAVAILABLE", message: "Accounts need a connection" } },
		});
		const state = await desktop.ask("/window/state");
		expect(state).toEqual({
			status: 200,
			body: {
				app: APP,
				name: "PDF toolkit",
				version: VERSION,
				site: null,
				channel: "stable",
				channels: [],
				updates: {
					supported: false,
					state: "idle",
					checked: false,
					available: null,
					progress: null,
					problem: null,
				},
			},
		});
		// With no website there is nothing to sign in to.
		expect(await desktop.text()).not.toContain("Sign in");

		// An address of the web goes to the person's browser, and the app stays as it is.
		await desktop.run("window.stayed = true");
		expect(await desktop.run("return window.open('https://example.org/a?b=c') === null")).toBe(
			true,
		);
		await expect.poll(() => desktop?.handed()).toEqual(["https://example.org/a?b=c"]);
		await desktop.run("window.open('file:///etc/passwd'); window.open('javascript:alert(1)')");
		// So does a page of the website that the top page sets out for: the app is not replaced.
		const outside = `${baseURL}/apps/${APP}`;
		await desktop.run(
			"const [address] = arguments; setTimeout(() => { location.href = address; }, 0)",
			outside,
		);
		await expect.poll(() => desktop?.handed().at(-1), { timeout: SLOW }).toBe(outside);
		// A page that cannot be reached changes nothing.
		await desktop.run("setTimeout(() => { location.href = 'http://127.0.0.1:9/away'; }, 0)");
		await expect.poll(() => desktop?.url()).toBe(HOME_PAGE);
		expect(desktop.handed()).toHaveLength(2);
		expect(await desktop.run("return window.stayed")).toBe(true);
	});

	test("signs in through the person's browser and signs out again", async ({
		page,
		baseURL,
	}, testInfo) => {
		const site = baseURL ?? "";
		const home = testInfo.outputPath("home");
		await signIn(page, { name: "Ada" });
		desktop = await DesktopWindow.open(home, { site, app: FILES_APP });
		await shown(desktop, FILES_APP);
		expect(await desktop.ask("/api/me")).toMatchObject({ status: 200, body: { user: null } });
		// The window has no bar and no Sign in of its own.
		expect(await desktop.text()).not.toContain("Sign in");

		// The app saves to the cloud, and Openware offers the sign-in that needs.
		await desktop.clickInFrame("Save note to cloud");
		await expect
			.poll(() => desktop?.handed().at(-1) ?? "", { timeout: SLOW })
			.toContain("/account/app?challenge=");
		const link = new URL(desktop.handed().at(-1) ?? "");
		expect(link.origin).toBe(site);
		expect(link.searchParams.get("app")).toBe(FILES_APP);
		expect(link.searchParams.get("device")).toBe(hostname());
		expect(link.searchParams.get("challenge")).toMatch(/^[0-9a-f]{64}$/);
		expect(link.searchParams.get("state")).toMatch(/^[0-9a-f]{32}$/);
		await expect.poll(() => desktop?.text()).toContain("Finish signing in in your browser");

		await page.goto(link.href);
		await expect(
			page.getByText(`Example on ${hostname()} will be signed in as Ada.`),
		).toBeVisible();
		await page.getByRole("button", { name: "Continue", exact: true }).click();
		await expect(page).toHaveURL(`${site}/account/app/return?app=${FILES_APP}`);
		await expect(page.getByRole("heading", { name: "Go back to the app" })).toBeVisible();

		await expect
			.poll(() => desktop?.ask("/api/me"), { timeout: SLOW })
			.toMatchObject({ status: 200, body: { user: { displayName: "Ada" } } });
		await expect.poll(() => desktop?.text()).not.toContain("Finish signing in in your browser");
		// The program keeps the session, in a file of the user's own. The page has no cookie.
		const session = join(home, "state", FILES_APP, "session-stable.json");
		expect(Object.keys(JSON.parse(readFileSync(session, "utf8")))).toHaveLength(1);
		expect(await desktop.run("return document.cookie")).toBe("");
		expect(await desktop.url()).toBe(`${SHELL_ORIGIN}/t/${FILES_APP}`);
		// The save that asked for the sign-in went through.
		await expect
			.poll(() => desktop?.inFrame<string>("return document.body.innerText"), { timeout: SLOW })
			.toMatch(/note-\d{4}-\d{2}-\d{2}\.txt/);

		// The cloud's dialog names the account and signs it out.
		await desktop.clickInFrame("Open from cloud");
		await expect.poll(() => desktop?.text(), { timeout: SLOW }).toContain("Signed in as Ada");
		await desktop.click("Sign out");
		await expect
			.poll(() => desktop?.ask("/api/me"), { timeout: SLOW })
			.toMatchObject({ status: 200, body: { user: null } });
		expect(existsSync(session)).toBe(false);
		// The person's browser keeps its own session.
		await page.goto("/account");
		await expect(
			page.getByRole("heading", { name: "Account", exact: true, level: 1 }),
		).toBeVisible();
	});

	test("a cancelled sign-in changes nothing", async ({ page, baseURL }, testInfo) => {
		const site = baseURL ?? "";
		await signIn(page, { name: "Grace" });
		desktop = await DesktopWindow.open(testInfo.outputPath("home"), { site, app: FILES_APP });
		await shown(desktop, FILES_APP);
		await desktop.clickInFrame("Save note to cloud");
		await expect
			.poll(() => desktop?.handed().at(-1) ?? "", { timeout: SLOW })
			.toContain("/account/app?challenge=");
		await page.goto(desktop.handed().at(-1) ?? "");
		await page.getByRole("button", { name: "Cancel" }).click();
		await expect(page).toHaveURL(`${site}/account/app/cancelled?app=${FILES_APP}`);
		await expect.poll(() => desktop?.text()).not.toContain("Finish signing in in your browser");
		expect(await desktop.ask("/api/me")).toMatchObject({ status: 200, body: { user: null } });
		// The app hears why its save did not happen.
		await expect
			.poll(() => desktop?.inFrame<string>("return document.body.innerText"), { timeout: SLOW })
			.toContain("Sign in to use cloud storage");
	});

	test("says there is no connection when the website cannot be reached, and still runs", async ({
		baseURL,
	}, testInfo) => {
		const closed = `http://127.0.0.1:${await freePort()}`;
		desktop = await DesktopWindow.open(testInfo.outputPath("home"), {
			site: closed,
			app: FILES_APP,
		});
		await shown(desktop, FILES_APP);
		// Nothing is asked of the person: the app that wants the cloud hears that it needs a connection.
		await desktop.clickInFrame("Save note to cloud");
		await expect
			.poll(() => desktop?.inFrame<string>("return document.body.innerText"), { timeout: SLOW })
			.toContain("Cloud files need a connection");
		expect(await desktop.text()).not.toContain("Finish signing in in your browser");
		expect(await desktop.ask("/api/me")).toMatchObject({
			status: 503,
			body: { error: { code: "UNAVAILABLE" } },
		});
		expect(await desktop.ask("/window/state")).toMatchObject({
			body: { site: closed, channels: ["stable"], updates: { problem: null } },
		});
		expect(baseURL).toBeDefined();
	});

	test("saves a download where the person says and keeps its data between runs", async ({
		baseURL,
	}, testInfo) => {
		const home = testInfo.outputPath("home");
		desktop = await DesktopWindow.open(home);
		await shown(desktop);
		await desktop.run(
			"localStorage.setItem('openware-window-test', 'kept');" +
				"const link = document.createElement('a');" +
				"link.href = URL.createObjectURL(new Blob(['saved by the window'], { type: 'text/plain' }));" +
				"link.download = 'note.txt'; document.body.append(link); link.click();",
		);
		const saved = join(desktop.downloads, "note.txt");
		await expect.poll(() => existsSync(saved), { timeout: SLOW }).toBe(true);
		await expect.poll(() => readFileSync(saved, "utf8")).toBe("saved by the window");
		// What the page stores is still there when the window is closed the moment after.
		await desktop.run("localStorage.setItem('openware-window-test', 'kept at the end')");
		await desktop.shut();
		await desktop.close();

		desktop = await DesktopWindow.open(home);
		await shown(desktop);
		expect(await desktop.run("return localStorage.getItem('openware-window-test')")).toBe(
			"kept at the end",
		);
		expect(baseURL).toBeDefined();
	});

	test("finds a newer version, shows what changed and installs it", async ({
		baseURL,
	}, testInfo) => {
		const home = testInfo.outputPath("home");
		const newer = Buffer.from("the newer version of the app");
		const { server, site, key } = await updateSite(newer);
		const target = join(home, "installed-app");
		mkdirSync(home, { recursive: true });
		copyFileSync(packaged(), target);
		try {
			desktop = await DesktopWindow.open(home, { site, settings: { public_key: key, target } });
			await shown(desktop);
			// The program looks for updates by itself, a moment after it starts, and says what it found.
			await expect
				.poll(() => desktop?.text(), { timeout: SLOW })
				.toContain("Version 9.9.9 of PDF toolkit is available");
			await desktop.click("Show update");
			await expect.poll(() => desktop?.text()).toContain("About PDF toolkit");
			expect(await desktop.text()).toContain(`Version ${VERSION}`);
			await expect
				.poll(() => desktop?.text(), { timeout: SLOW })
				.toContain("Version 9.9.9 is available");
			expect(await desktop.text()).toContain("Rotating pages");
			expect(await desktop.ask("/window/state")).toMatchObject({
				body: {
					updates: {
						supported: true,
						checked: true,
						available: { version: "9.9.9", size: newer.length, installable: true },
					},
				},
			});
			await desktop.click("Update and Restart");
			await expect.poll(() => readFileSync(target).equals(newer), { timeout: SLOW }).toBe(true);
			// A test installs to a file of its own, so this window stays and has nothing left to offer.
			await expect
				.poll(() => desktop?.ask("/window/state"), { timeout: SLOW })
				.toMatchObject({ body: { updates: { state: "idle", available: null, problem: null } } });
		} finally {
			server.close();
		}
		expect(baseURL).toBeDefined();
	});

	test("gives the app a file it is started with, also when it is already open", async ({
		baseURL,
	}, testInfo) => {
		const home = testInfo.outputPath("home");
		mkdirSync(home, { recursive: true });
		const [first, second] = [join(home, "first note.txt"), join(home, "second.txt")];
		writeFileSync(first, "the first file");
		writeFileSync(second, "the second file");
		desktop = await DesktopWindow.open(home, {
			app: FILES_APP,
			args: [first, join(home, "none.txt")],
		});
		await shown(desktop, FILES_APP);
		await expect
			.poll(() => desktop?.text(), { timeout: SLOW })
			.toContain("first note.txt is ready to open in Example.");
		// The shell took the file from the program, and the app gets it without a chooser.
		expect(await desktop.ask("/window/files")).toEqual({ status: 200, body: { files: [] } });
		await desktop.clickInFrame("Open files");
		await expect.poll(() => desktop?.frameText(), { timeout: SLOW }).toContain("first note.txt");
		await expect.poll(() => desktop?.text()).not.toContain("is ready to open");

		// A second start gives its files to the window that is open, and ends. Several files
		// arrive together.
		const third = join(home, "third.txt");
		writeFileSync(third, "the third file");
		expect(desktop.again([second, third])).toBe(0);
		await expect
			.poll(() => desktop?.text(), { timeout: SLOW })
			.toContain("second.txt and 1 more are ready to open in Example.");
		await desktop.clickInFrame("Open files");
		await expect.poll(() => desktop?.frameText(), { timeout: SLOW }).toContain("second.txt");
		expect(await desktop.frameText()).toContain("third.txt");
		expect(baseURL).toBeDefined();
	});

	test("prints what the app prints: its pages alone, drawn for the printer", async ({
		baseURL,
	}, testInfo) => {
		test.setTimeout(3 * SLOW);
		const home = testInfo.outputPath("home");
		mkdirSync(home, { recursive: true });
		const file = join(home, "notes.txt");
		writeFileSync(file, "Notes");
		desktop = await DesktopWindow.open(home, { app: FILES_APP, args: [file] });
		await shown(desktop, FILES_APP);
		await desktop.clickInFrame("Open files");
		await expect.poll(() => desktop?.frameText(), { timeout: SLOW }).toContain("notes.txt");

		// The system's print dialog would hold the page until somebody answers it.
		await desktop.run("window.print = () => document.body.setAttribute('data-printed', '')");
		await desktop.clickInFrame("Print report");
		const printed = () =>
			desktop?.run<number[]>(
				"return document.body.hasAttribute('data-printed')" +
					" ? [...document.querySelectorAll('.print-pages img')].map((sheet) => sheet.naturalWidth) : []",
			);
		await expect.poll(printed, { timeout: SLOW }).toEqual([2480]);
		expect(baseURL).toBeDefined();
	});

	test("sends a file the app saved to another installed app", async ({ baseURL }, testInfo) => {
		const home = testInfo.outputPath("home");
		const [apps, sent, note] = [join(home, "apps"), join(home, "sent.txt"), join(home, "note.txt")];
		// Two apps as the Openware app installs them: one opens text files, the other does not.
		for (const [id, opens] of Object.entries({ reader: [".txt"], "wave-editor": [".wav"] })) {
			mkdirSync(join(apps, id), { recursive: true });
			writeFileSync(join(apps, id, id), "stand-in");
			const record = { id, name: `The ${id}`, project: id, version: "1.0.0", opens };
			writeFileSync(join(apps, id, "app.json"), JSON.stringify(record));
		}
		writeFileSync(note, "a note");
		desktop = await DesktopWindow.open(home, {
			app: FILES_APP,
			args: [note],
			// The program writes what it would start to this file, and starts nothing.
			env: { OPENWARE_APPS_HOME: apps, OPENWARE_HANDOFF_TEST: sent },
		});
		await shown(desktop, FILES_APP);
		expect(await desktop.ask("/window/handoff/targets?name=Report.TXT")).toEqual({
			status: 200,
			body: { targets: [{ id: "reader", name: "The reader", project: "reader" }] },
		});
		expect(await desktop.ask("/window/handoff/targets?name=report.pdf")).toEqual({
			status: 200,
			body: { targets: [] },
		});

		await desktop.clickInFrame("Open files");
		await expect.poll(() => desktop?.frameText(), { timeout: SLOW }).toContain("note.txt");
		await desktop.clickInFrame("Save report");
		const saved = join(desktop.downloads, "checksums.txt");
		await expect.poll(() => existsSync(saved), { timeout: SLOW }).toBe(true);
		// One installed app opens the file, so the notice names it.
		await desktop.click("Open in The reader");
		await expect.poll(() => existsSync(sent), { timeout: SLOW }).toBe(true);
		const [app, file] = readFileSync(sent, "utf8").trim().split("\t");
		expect(app).toBe("reader");
		expect(file).toMatch(/[/]state[/]example[/]handoff[/][0-9a-f]{16}[/]checksums\.txt$/);
		expect(readFileSync(file ?? "", "utf8")).toBe(readFileSync(saved, "utf8"));
		await expect.poll(() => desktop?.text()).toContain("Opened checksums.txt in The reader");

		// The app also sends a file by itself, without saving it first: it goes straight to the
		// one installed app that opens it.
		await desktop.clickInFrame("Send report");
		await expect
			.poll(() => readFileSync(sent, "utf8").trim().split("\n").length, { timeout: SLOW })
			.toBe(2);
		const [, again] = readFileSync(sent, "utf8").trim().split("\n");
		expect(again).toMatch(/^reader\t.*[/]handoff[/][0-9a-f]{16}[/]checksums\.txt$/);
		expect(again?.split("\t")[1]).not.toBe(file);
		expect(baseURL).toBeDefined();
	});

	test("answers its command line, and the program without an app says so", async ({
		baseURL,
	}, testInfo) => {
		const home = testInfo.outputPath("home");
		const version = program(home, ["version"]);
		expect([version.status, version.stdout.trim()]).toEqual([0, VERSION]);

		const icon = join(home, "icon.png");
		const drawn = program(home, ["icon", icon]);
		expect(drawn.status, drawn.stderr).toBe(0);
		expect(readFileSync(icon).subarray(1, 4).toString()).toBe("PNG");
		const ico = join(home, "icon.ico");
		expect(program(home, ["icon", ico]).status).toBe(0);
		expect([...readFileSync(ico).subarray(0, 4)]).toEqual([0, 0, 1, 0]);

		expect(program(home, ["channel"]).stdout.trim()).toBe("stable");
		expect(program(home, ["channel", "preview"]).status).toBe(0);
		expect(program(home, ["channel"]).stdout.trim()).toBe("preview");
		const nightly = program(home, ["channel", "nightly"]);
		expect([nightly.status, nightly.stderr.trim()]).toEqual([
			2,
			"nightly is not an update channel.",
		]);
		expect(program(home, ["--app", "notes"]).status).toBe(2);
		expect(program(home, ["icon"]).status).toBe(2);

		const bare = program(home, ["version"], RUNTIME);
		expect(bare.status).toBe(1);
		expect(bare.stderr).toContain("This program holds no app.");
		expect(baseURL).toBeDefined();
	});
});

/** Signs the window out through its account menu. */
