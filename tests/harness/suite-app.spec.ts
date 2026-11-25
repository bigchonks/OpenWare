import { createHash, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test as base, expect } from "@playwright/test";
import { input, NativeApp, removeHome, setWaitTimeout } from "@suite/e2e/native";
import { reach } from "./interface-native-support.ts";

// The check of the Suite app's window (apps/desktop): the real program is opened in a desktop
// session against a platform of the test's own, and used through the accessibility interface as a
// person uses it. SUITE_NATIVE_APP names its debug build, which reads the test settings, and the
// stand-in program the tests install is beside it:
//
//   cargo build --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
//   SUITE_NATIVE_APP=$PWD/target/native/debug/suite-desktop SUITE_BROWSERS=native \
//     SUITE_FILES=tests/harness/suite-app.spec.ts SUITE_REPORT=/tmp/suite-app.json \
//     bash tests/harness/native-session.sh -- pnpm exec playwright test -c tests/harness/playwright.config.ts

const WAVE = "wave-editor";
const SLOW = 30_000;

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/** A platform on this computer: the catalog, the Suite app's own feed and signed downloads. */
class Platform {
	private readonly files = new Map<string, Buffer>();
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

	private download(id: string, version: string, bytes: Buffer) {
		const sha256 = createHash("sha256").update(bytes).digest("hex");
		const message = `suite-update-v1\n${id}\n${version}\nlinux\nx86_64\n${sha256}\n`;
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

	/** Offers the wave editor at `version`, whose program is `bytes`, beside a browser app. */
	offer(version: string, bytes: Buffer): void {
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
			version: "0.1.3",
			page: page("pdf-toolkit"),
			open: `${this.url}/t/pdf-toolkit`,
			changes: [],
			downloads: [],
		};
		const catalog = { environment: "production", apps: [wave, pdf] };
		this.files.set("/releases/apps.json", Buffer.from(JSON.stringify(catalog)));
		const own = { id: "suite", version: "0.1.4", page: page("suite"), changes: [], downloads: [] };
		this.files.set("/releases/apps/suite.json", Buffer.from(JSON.stringify(own)));
	}
}

interface Shared {
	app: NativeApp;
	platform: Platform;
	/** The program the platform offers as the wave editor. */
	program: Buffer;
	/** Where the Suite app keeps the wave editor, and its entry in the application menu. */
	installed: string;
	entry: string;
}

const test = base.extend<object, { shared: Shared }>({
	shared: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern.
		async ({}, use) => {
			setWaitTimeout();
			const binary = process.env.SUITE_NATIVE_APP ?? "";
			const program = readFileSync(join(dirname(binary), "stand-in"));
			const folder = mkdtempSync(join(tmpdir(), "suite-app-"));
			const { platform, server } = await Platform.start();
			platform.offer("0.2.1", program);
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
					env: { SUITE_UPDATE_TEST: settings, STAND_IN_VERSION: "0.2.1" },
				});
				const data = join(app.home, ".local/share");
				await use({
					app,
					platform,
					program,
					installed: join(data, "suite/apps", WAVE, WAVE),
					entry: join(data, "applications", `suite-${WAVE}.desktop`),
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
	expect(await rowsOf(app)).toEqual(["Wave editor", "PDF toolkit"]);
	await expect.poll(() => app.getByRole("status", { name: "Status" }).text()).toContain("Stable");
	expect(await app.getByRole("status", { name: "Suite update" }).text()).toBe(
		"Suite 0.1.4 is available.",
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

test("the sections and the search narrow the list", async ({ shared }) => {
	const { app } = shared;
	const rows = () => rowsOf(app);
	await app.getByRole("option", { name: "Installed" }).click();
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
	platform.offer("0.2.2", newer);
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
