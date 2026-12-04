import { type ChildProcess, spawn } from "node:child_process";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Atspi, type NodeRef, ROOT } from "./atspi.ts";
import { input } from "./input.ts";
import { NativeLocator, type Query, type Role } from "./locator.ts";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");
const DBUS: NodeRef = { bus: "org.freedesktop.DBus", path: "/org/freedesktop/DBus" };

// Apps still running when the test process ends, however it ends, end with it: an app left behind
// keeps its memory until the session closes.
const running = new Set<ChildProcess>();
process.once("exit", () => {
	for (const child of running) child.kill("SIGKILL");
});

function track(child: ChildProcess): void {
	running.add(child);
	child.once("exit", () => running.delete(child));
}

/** Sends a process the signal and waits until it has gone; one that never started has nothing to end. */
async function end(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
	if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
	const exited = new Promise((done) => child.once("exit", done));
	child.kill(signal);
	await exited;
}

// The home folders launch made, each with the apps opened on it. A home that was passed in is not
// here: it is its owner's to remove.
const homes = new Map<string, NativeApp[]>();

/**
 * Removes the home folder launch made for an app, after ending every app still open on it, and
 * answers whether it did. Apps opened again share their first app's home, so it goes once. A home
 * that was passed to launch is left as it is.
 */
export async function removeHome(home: string): Promise<boolean> {
	const apps = homes.get(home);
	if (apps === undefined) return false;
	homes.delete(home);
	for (const app of apps) await app.kill().catch(() => undefined);
	await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	return true;
}

export interface LaunchOptions {
	/** The app's binary; defaults to OPENWARE_NATIVE_APP, which the harness sets. */
	binary?: string;
	/** The app's home folder, where it keeps settings and autosaves; a new one by default. */
	home?: string;
	/** Command-line arguments, such as files to open. */
	args?: string[];
	/** More environment variables for the app. */
	env?: Record<string, string>;
}

/** A native tool running in the session, found on the accessibility bus by its process. */
export class NativeApp {
	readonly atspi: Atspi;
	readonly process: ChildProcess;
	readonly home: string;
	private readonly binary: string;

	private constructor(atspi: Atspi, child: ChildProcess, home: string, binary: string) {
		this.atspi = atspi;
		this.process = child;
		this.home = home;
		this.binary = binary;
	}

	static async launch(options: LaunchOptions = {}): Promise<NativeApp> {
		const binary = options.binary ?? process.env.OPENWARE_NATIVE_APP;
		if (binary === undefined)
			throw new Error("OPENWARE_NATIVE_APP is not set; run through the harness");
		const home = options.home ?? (await mkdtemp(join(tmpdir(), "openware-native-")));
		if (options.home === undefined) homes.set(home, []);
		// The session's ALSA devices, Test Output and Test Input, as the app finds them in its home.
		const alsa = process.env.OPENWARE_ALSA_CONFIG;
		if (alsa !== undefined) await copyFile(alsa, join(home, ".asoundrc"));
		const child = spawn(binary, options.args ?? [], {
			env: {
				// The specs name controls in English, whatever language the machine is in.
				OPENWARE_LANGUAGE: "en",
				...process.env,
				...options.env,
				HOME: home,
				XDG_CONFIG_HOME: join(home, ".config"),
				XDG_DATA_HOME: join(home, ".local/share"),
				// A tool has one window for each state folder: this app's is its own.
				XDG_STATE_HOME: join(home, ".local/state"),
			},
			stdio: "ignore",
		});
		track(child);
		const stopped = new Promise<never>((_, reject) => {
			child.on("error", (error) => reject(new Error(`${binary} did not start: ${error.message}`)));
			child.once("exit", (code, signal) =>
				reject(new Error(`${binary} exited before its window opened (${signal ?? code})`)),
			);
		});
		const connecting = Atspi.connect();
		try {
			const app = new NativeApp(await Promise.race([connecting, stopped]), child, home, binary);
			await Promise.race([app.window().waitFor("attached", 30_000), stopped]);
			homes.get(home)?.push(app);
			return app;
		} catch (error) {
			connecting.then((atspi) => atspi.disconnect()).catch(() => undefined);
			await end(child, "SIGKILL");
			// No app came of a home made here, so nothing else would remove it.
			if (options.home === undefined) await removeHome(home).catch(() => undefined);
			throw error;
		} finally {
			stopped.catch(() => undefined);
		}
	}

	/** The app's top-level accessible objects: one per connection the process holds on the bus. */
	async roots(): Promise<NodeRef[]> {
		const roots: NodeRef[] = [];
		for (const app of await this.atspi.children(ROOT)) {
			const [pid] = await this.atspi
				.call(DBUS, "org.freedesktop.DBus", "GetConnectionUnixProcessID", {
					signature: "s",
					body: [app.bus],
				})
				.catch(() => [undefined]);
			// A process that never started has no connection, whatever the bus fails to answer.
			if (pid !== undefined && pid === this.process.pid) roots.push(app);
		}
		return roots;
	}

	/** The app's main window or any window it opens, as a scope for locators. */
	window(): NativeLocator {
		return new NativeLocator(this.atspi, async () => {
			const windows: NodeRef[] = [];
			for (const root of await this.roots()) windows.push(...(await this.atspi.children(root)));
			return windows;
		});
	}

	getByRole(role: Role | Role[], options: Omit<Query, "role"> = {}): NativeLocator {
		return this.window().getByRole(role, options);
	}

	readonly keyboard = {
		press: input.press,
		down: input.keyDown,
		up: input.keyUp,
		type: input.type,
	};
	readonly mouse = { click: input.click, drag: input.drag, wheel: input.wheel };

	/** Ends the app as a person closing its window would, waiting for it to exit. */
	async close(): Promise<void> {
		await this.stop("SIGTERM");
	}

	/** Ends the app's process at once, as a crash would. */
	async kill(): Promise<void> {
		await this.stop("SIGKILL");
	}

	private async stop(signal: NodeJS.Signals): Promise<void> {
		try {
			this.atspi.disconnect();
		} finally {
			await end(this.process, signal);
		}
	}

	/** Opens the app again with the same home folder, after close or kill. */
	async reopen(): Promise<NativeApp> {
		return NativeApp.launch({ binary: this.binary, home: this.home });
	}
}

/** A shared input file from product/fixtures/<project>/, as a path for the system's file dialogs. */
export function fixturePath(project: string, name: string): string {
	return join(REPO_ROOT, "product/fixtures", project, name);
}
