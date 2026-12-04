import { mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { input, NativeApp, type Role, removeHome, setWaitTimeout } from "@openware/e2e/native";
import { test as base, expect } from "@playwright/test";
import { activate, reach, type Target } from "./interface-native-support.ts";
import { expectRuns } from "./interface-support.ts";

// The check of Openware's own controls for native tools (packages/native-sdk, `openware_native::ui`):
// the crate's gallery example is opened as a tool is, and each control is found and used with the
// code the owner's interface check of a tool uses. A tool built from these controls therefore
// passes that check for them. OPENWARE_NATIVE_APP names the gallery's binary:
//
//   cargo build --offline --manifest-path packages/native-sdk/Cargo.toml --example gallery
//   OPENWARE_NATIVE_APP=target/native/debug/examples/gallery OPENWARE_BROWSERS=native \
//     OPENWARE_FILES=tests/harness/native-controls.spec.ts OPENWARE_REPORT=/tmp/native-controls.json \
//     bash tests/harness/native-session.sh -- pnpm exec playwright test -c tests/harness/playwright.config.ts

interface Check {
	target: Target;
	/** The control that opens the dialog the target is in. */
	opener?: Target;
	/** What the gallery notes when the control is used. */
	command: string;
}

const control = (role: string, name: string, menu: string[] = []): Target => ({ role, name, menu });

/** A control of the gallery's floating Mixer window, which View > Mixer opens. */
function inMixer(role: string, name: string, command: string, menu: string[] = []): Check {
	return {
		target: { role, name, menu, dialog: menu.length > 0 ? null : "Mixer" },
		opener: control("menuitem", "Mixer", ["View"]),
		command,
	};
}

const CHECKS: Check[] = [
	{ target: control("button", "Play"), command: "transport.play" },
	{ target: control("button", "Stop"), command: "transport.stop" },
	{ target: control("button", "Loop"), command: "transport.loop" },
	{ target: control("button", "Undo"), command: "edit.undo" },
	{ target: control("button", "Delete Track"), command: "track.delete" },
	{ target: control("slider", "Playback speed"), command: "transport.playback-speed" },
	{ target: control("menuitem", "Import", ["File"]), command: "file.import" },
	{
		target: control("menuitem", "Export Labels", ["File", "Export"]),
		command: "file.export-labels",
	},
	{ target: control("menuitem", "Snap to Grid", ["View"]), command: "view.snap" },
	{ target: control("menuitem", "48000 Hz", ["View"]), command: "view.rate" },
	{ target: control("spinbutton", "Threshold"), command: "effect.threshold" },
	{ target: control("spinbutton", "Channels"), command: "effect.channels" },
	{ target: control("combobox", "Format"), command: "export.format" },
	{ target: control("textbox", "Title"), command: "export.title" },
	{ target: control("checkbox", "Trim blank space"), command: "export.trim" },
	{ target: control("radio", "Mono"), command: "effect.layout" },
	{ target: control("tab", "Messages"), command: "view.tab" },
	{
		target: { role: "button", name: "Export", menu: [], dialog: "Export Audio" },
		opener: control("button", "Export"),
		command: "export.run",
	},
	inMixer("slider", "Track gain", "mixer.gain"),
	inMixer("button", "Reset gain", "mixer.reset"),
	inMixer("button", "Mute track", "mixer.mute"),
	inMixer("menuitem", "Rename", "track.rename", ["Track menu"]),
	inMixer("textbox", "Search steps", "mixer.search"),
	inMixer("option", "Normalize", "history.go"),
];

interface Shared {
	app: NativeApp;
	log: string;
}

function logged(log: string): string[] {
	try {
		return readFileSync(log, "utf8").split("\n").filter(Boolean);
	} catch {
		return [];
	}
}

const test = base.extend<object, { shared: Shared }>({
	shared: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern.
		async ({}, use) => {
			setWaitTimeout();
			const folder = mkdtempSync(join(tmpdir(), "openware-controls-"));
			const log = join(folder, "commands.log");
			let app: NativeApp | undefined;
			try {
				app = await NativeApp.launch({ env: { OPENWARE_COMMAND_LOG: log } });
				await use({ app, log });
			} finally {
				if (app !== undefined) {
					await app.kill().catch(() => undefined);
					await removeHome(app.home).catch(() => undefined);
				}
				await rm(folder, { recursive: true, force: true }).catch(() => undefined);
			}
		},
		{ scope: "worker" },
	],
});

test.beforeEach(async () => {
	await input.press("Escape");
	await input.press("Escape");
});

for (const check of CHECKS) {
	const place = [...check.target.menu, check.target.dialog ?? ""].filter(Boolean).join(" > ");
	const title = `${check.target.role} ${check.target.name}${place ? ` in ${place}` : ""}`;
	test(title, async ({ shared }) => {
		const { app, log } = shared;
		if (check.opener) await (await reach(app, check.opener)).click();
		const before = logged(log).length;
		const found = await reach(app, check.target);
		await found.waitFor("attached");
		expect(await found.isEnabled(), "the control is enabled").toBe(true);
		await activate(found, check.target.role, async () =>
			logged(log).slice(before).includes(check.command),
		);
		await expectRuns(() => logged(log).slice(before), check.command, `Using the ${title}`);
	});
}

test("toggles read as pressed and checked", async ({ shared }) => {
	const { app } = shared;
	const loop = app.getByRole("button", { name: "Loop" });
	const was = await loop.isPressed();
	await loop.click();
	await expect.poll(() => loop.isPressed()).toBe(!was);
	const trim = app.getByRole("checkbox", { name: "Trim blank space" });
	await trim.setChecked(true);
	await expect.poll(() => trim.isChecked()).toBe(true);
	// A check item closes its menu, so the menu is opened again to read it.
	const view = app.getByRole("button", { name: "View" });
	const snap = app.getByRole("menuitemcheckbox", { name: "Snap to Grid" });
	await view.click();
	const checked = await snap.isChecked();
	await snap.click();
	await view.click();
	await expect.poll(() => snap.isChecked()).toBe(!checked);
});

test("the window follows the language chosen in it, Openware's own words too", async ({
	shared,
}) => {
	const { app } = shared;
	const choose = async (from: string, language: string) => {
		await app.getByRole("combobox", { name: from }).click();
		await app.getByRole("option", { name: language }).click();
	};
	await app.getByRole("button", { name: "Hello" }).waitFor("attached");
	await choose("Language", "Deutsch");
	await app.getByRole("button", { name: "Hallo" }).waitFor("attached");
	const item = { role: "menuitem", name: "Export Audio", menu: ["File", "Export"] };
	await (await reach(app, item)).click();
	const exporting = app.getByRole("dialog", { name: "Export Audio" });
	await exporting.getByRole("button", { name: "Abbrechen" }).click();
	await expect.poll(() => exporting.count()).toBe(0);
	// Every language is listed by its own name, so the way back is found from any of them.
	await choose("Sprache", "English");
	await app.getByRole("button", { name: "Hello" }).waitFor("attached");
});

test("a disabled control is found and reads as disabled", async ({ shared }) => {
	const redo = shared.app.getByRole("button", { name: "Redo" });
	await redo.waitFor("attached");
	expect(await redo.isEnabled()).toBe(false);
});

test("the parts of the window are found by role and name", async ({ shared }) => {
	const { app } = shared;
	const parts: [Role, string][] = [
		["toolbar", "Transport"],
		["toolbar", "Edit"],
		["tablist", "Workspace"],
		["status", "Status"],
	];
	for (const [role, name] of parts) {
		await app.getByRole(role, { name }).waitFor("attached");
	}
	await app.getByRole("tab", { name: "Messages" }).click();
	await app.getByRole("alert", { name: "Import failed" }).waitFor("attached");
	await app.getByRole("button", { name: "File" }).click();
	await app.getByRole("menuitem", { name: "Show Message" }).click();
	const message = app.getByRole("dialog", { name: "Import failed" });
	await message.waitFor("attached");
	await message.getByRole("button", { name: "OK" }).click();
	await expect.poll(() => message.count()).toBe(0);
});
