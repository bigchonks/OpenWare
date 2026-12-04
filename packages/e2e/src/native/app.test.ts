import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NativeApp, removeHome } from "./app.ts";
import { Atspi, type NodeRef, ROOT } from "./atspi.ts";

// A stand-in for a native tool: it keeps a file in its home and runs until it is ended. FAKE_APP_PID
// is where it notes its process, which the stand-in for the accessibility bus answers with.
const OPENS = `#!/bin/sh
mkdir -p "$HOME/.config/app"
echo settings > "$HOME/.config/app/settings"
echo $$ > "$FAKE_APP_PID"
exec sleep 30
`;
const EXITS = "#!/bin/sh\nexit 3\n";

// What app.ts removes passes here first, so a test can look at the moment a folder is about to go.
const removal = vi.hoisted(() => ({ starts: (_path: string): void => undefined }));
vi.mock("node:fs/promises", async (original) => {
	const actual = await original<typeof import("node:fs/promises")>();
	const rm: typeof actual.rm = (path, options) => {
		removal.starts(String(path));
		return actual.rm(path, options);
	};
	return { ...actual, rm };
});

const APP: NodeRef = { bus: ":1.7", path: "/org/a11y/atspi/accessible/root" };
const WINDOW: NodeRef = { bus: ":1.7", path: "/window" };

// Made when Openware runs, so a machine that skips it is left nothing.
let folder: string;
let temporary: string;
let pidFile: string;
let opens: string;
let exits: string;
const before = process.env.TMPDIR;
const launched: NativeApp[] = [];

async function launch(binary: string, home?: string): Promise<NativeApp> {
	const app = await NativeApp.launch(home === undefined ? { binary } : { binary, home });
	launched.push(app);
	return app;
}

describe.skipIf(process.platform === "win32")("NativeApp home folders", () => {
	beforeAll(() => {
		folder = mkdtempSync(join(tmpdir(), "openware-app-"));
		temporary = join(folder, "tmp");
		pidFile = join(folder, "pid");
		opens = join(folder, "opens");
		exits = join(folder, "exits");
		mkdirSync(temporary);
		for (const [path, script] of [
			[opens, OPENS],
			[exits, EXITS],
		] as const) {
			writeFileSync(path, script);
			chmodSync(path, 0o755);
		}
		process.env.TMPDIR = temporary;
		process.env.FAKE_APP_PID = pidFile;
		// One app with one window, owned by the process the stand-in noted.
		vi.spyOn(Atspi, "connect").mockImplementation(
			async () =>
				({
					children: async (ref: NodeRef) => (ref === ROOT ? [APP] : ref === APP ? [WINDOW] : []),
					call: async () => [Number(readFileSync(pidFile, "utf8"))],
					disconnect: () => undefined,
				}) as unknown as Atspi,
		);
	});
	afterEach(async () => {
		for (const app of launched.splice(0)) await app.kill();
		removal.starts = () => undefined;
		rmSync(pidFile, { force: true });
	});
	afterAll(() => {
		vi.restoreAllMocks();
		if (before === undefined) delete process.env.TMPDIR;
		else process.env.TMPDIR = before;
		delete process.env.FAKE_APP_PID;
		rmSync(folder, { recursive: true, force: true });
	});

	it("removes the home it made, once, after ending the apps still open on it", async () => {
		const app = await launch(opens);
		expect(dirname(app.home)).toBe(temporary);
		await app.close();
		const again = await app.reopen();
		expect(again.home).toBe(app.home);
		expect(existsSync(join(app.home, ".config/app/settings"))).toBe(true);

		expect(await removeHome(app.home)).toBe(true);
		expect(again.process.signalCode).toBe("SIGKILL");
		expect(readdirSync(temporary)).toEqual([]);
		expect(await removeHome(app.home)).toBe(false);
	});

	it("leaves a home that was passed in, and the app on it", async () => {
		const home = mkdtempSync(join(folder, "home-"));
		const app = await launch(opens, home);
		expect(await removeHome(home)).toBe(false);
		expect(existsSync(join(home, ".config/app/settings"))).toBe(true);
		expect([app.process.exitCode, app.process.signalCode]).toEqual([null, null]);
	});

	it("removes the home it made for an app that does not open", async () => {
		await expect(launch(exits)).rejects.toThrow("exited before its window opened (3)");
		expect(readdirSync(temporary)).toEqual([]);
	});

	it("fails at once, and removes the home it made, for a binary that is not there", async () => {
		await expect(launch(join(folder, "missing"))).rejects.toThrow("did not start");
		expect(readdirSync(temporary)).toEqual([]);
	});

	it("does not wait for a binary that is not there when the bus fails first", async () => {
		vi.mocked(Atspi.connect).mockRejectedValueOnce(new Error("no accessibility bus"));
		await expect(launch(join(folder, "missing"))).rejects.toThrow("no accessibility bus");
		expect(readdirSync(temporary)).toEqual([]);
	});

	it("ends an app whose window cannot be reached before removing the home it made", async () => {
		let pid = 0;
		let runningAtRemoval: boolean | undefined;
		removal.starts = () => {
			try {
				process.kill(pid, 0);
				runningAtRemoval = true;
			} catch {
				runningAtRemoval = false;
			}
		};
		vi.mocked(Atspi.connect).mockImplementationOnce(async () => {
			// The bus fails once the app is up and has written to its home.
			pid = await vi.waitFor(() => {
				const noted = Number(readFileSync(pidFile, "utf8"));
				expect(noted).toBeGreaterThan(0);
				return noted;
			});
			throw new Error("no accessibility bus");
		});
		await expect(launch(opens)).rejects.toThrow("no accessibility bus");
		expect(runningAtRemoval).toBe(false);
		expect(readdirSync(temporary)).toEqual([]);
	});

	it("leaves a home that was passed in when the app does not open", async () => {
		const home = mkdtempSync(join(folder, "home-"));
		await expect(launch(exits, home)).rejects.toThrow("exited before its window opened (3)");
		expect(existsSync(home)).toBe(true);
	});
});
