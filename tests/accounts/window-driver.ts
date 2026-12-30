import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";

// Opens a desktop program's window in WebKitGTK, in a display of its own, and uses its page
// through WebKitWebDriver. A program is packaged from its debug build as packaging makes a
// download: with the built shell, and for a browser app the built app, after it in the same file.

/** The debug builds: the window of one browser app, and the Openware app. */
export const RUNTIMES = {
	window: process.env.OPENWARE_WINDOW ?? resolve("target/window/debug/openware-window"),
	openware: resolve("target/window/debug/openware-desktop"),
};
export const OPENWARE = "openware";
const runtimeOf = (app: string) => (app === OPENWARE ? RUNTIMES.openware : RUNTIMES.window);

/** The apps of tests/security/tools, which are their own builds. */
const FIXTURES = new Set(["notes"]);

const has = (tool: string) => spawnSync("which", [tool]).status === 0;

/** Where the source of an app is: the Example is one of the tests' own. */
const sourceOf = (app: string) => (app === "example" ? "tests/example" : `tools/${app}`);

/** Whether the debug build for these apps, the built apps and what drives the window are here. */
export const ready = (apps: string[]): boolean =>
	apps.every((app) => existsSync(runtimeOf(app))) &&
	apps.every(
		(app) =>
			app === OPENWARE ||
			FIXTURES.has(app) ||
			existsSync(resolve(sourceOf(app), "dist/index.html")),
	) &&
	["WebKitWebDriver", "xvfb-run", "openbox", "xdotool"].every(has);

export const VERSION = "0.1.0";
export const SHELL_ORIGIN = "openware://localhost";
export const SLOW = 30_000;

let packagedIn: string | undefined;

/** Removes the programs the tests packaged. */
export function removePackaged(): void {
	if (packagedIn !== undefined) rmSync(packagedIn, { recursive: true, force: true });
	packagedIn = undefined;
}

/** The program with the app after it: made once for each app, as packaging makes a download. */
export function packaged(app: string): string {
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
			...(app === "example" || FIXTURES.has(app) ? ["--fixtures"] : []),
		],
		{ encoding: "utf8" },
	);
	expect(made.status, made.stderr).toBe(0);
	writeFileSync(file, Buffer.concat([readFileSync(runtimeOf(app)), readFileSync(bundle)]), {
		mode: 0o755,
	});
	return file;
}

export const freePort = () =>
	new Promise<number>((found) => {
		const server = createServer();
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address() as AddressInfo;
			server.close(() => found(port));
		});
	});

export interface Options {
	/** The website of the Stable channel. Without one the build knows no website. */
	site?: string;
	/** More of the program's test settings, such as the key that verifies updates. */
	settings?: Record<string, string>;
	/** The app in the program, or `openware` for the Openware app. */
	app: string;
	/** What the program is started with: files for the app. */
	args?: string[];
	/** More of the program's environment. */
	env?: Record<string, string>;
}

/** Writes the settings a debug build reads in place of what packaging compiles in. */
export function writeSettings(home: string, options: Partial<Options>): string {
	mkdirSync(home, { recursive: true });
	const settings = join(home, "settings.json");
	writeFileSync(
		settings,
		JSON.stringify({ stable: options.site ?? "", preview: "", ...options.settings }),
	);
	return settings;
}

/** The window's program with its page, used through the driver. */
export class DesktopWindow {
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

	static async open(home: string, options: Options): Promise<DesktopWindow> {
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
			OPENWARE_WINDOW_AUTOMATION: options.app,
			// The display has no graphics card.
			WEBKIT_DISABLE_COMPOSITING_MODE: "1",
			OPENWARE_TEST_DISPLAY: join(home, "display"),
			// Without a desktop, GTK would wait half a minute for its services.
			DBUS_SESSION_BUS_ADDRESS: "disabled:",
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
		const app = this.program.split("/").at(-1);
		return app === OPENWARE ? OPENWARE : `openware-${app}`;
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

	/** Whether the app `id` has a window on this display. */
	shows(id: string): boolean {
		const env = {
			...process.env,
			DISPLAY: readFileSync(join(this.home, "display"), "utf8").trim(),
			XAUTHORITY: join(this.home, "xauth"),
		};
		const search = ["search", "--onlyvisible", "--classname", `openware-${id}`];
		return spawnSync("xdotool", search, { env }).status === 0;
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
