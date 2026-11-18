import { mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base, expect } from "@playwright/test";
import {
	fixturePath,
	input,
	NativeApp,
	type NativeLocator,
	type Recording,
	type Role,
	recordOutput,
	removeHome,
	setWaitTimeout,
	stopRecorders,
} from "@suite/e2e/native";
import { headlessCommands } from "./interface-support.ts";

// The owner's interface check of a native tool: the plan of interface-check.spec.ts, run against the
// release binary over the accessibility bus. The app opens the plan's files from its command line,
// runs the setup commands in SUITE_SETUP and records each command it runs in SUITE_COMMAND_LOG. One
// app serves a worker's checks; a failed check starts a fresh worker and so a fresh app.

interface Target {
	role: string;
	name: string;
	menu: string[];
	dialog?: string | null;
}

interface Check {
	title: string;
	command: string;
	kind: "control" | "shortcut";
	chooser: boolean;
	requires: string[];
	built: boolean;
	/** The control plays audio, and the build meets the criterion that says so: it is listened to. */
	sounds?: boolean;
	focus?: { role: string; name: string } | null;
	target?: Target;
	opener?: Target;
	keys?: string;
}

interface Plan {
	tool: string;
	project: string;
	open: string[];
	setup: { command: string; args?: Record<string, unknown> }[];
	checks: Check[];
}

interface Shared {
	app: NativeApp;
	log: string;
	/** The commands the build implements, or null when its headless binary does not answer. */
	implemented: string[] | null;
}

const plan = JSON.parse(readFileSync(process.env.SUITE_INTERFACE_PLAN ?? "", "utf8")) as Plan;

/** The commands the build implements, from its headless binary. */
async function implementedCommands(): Promise<string[]> {
	const binary = process.env.SUITE_HEADLESS;
	if (!binary) throw new Error("SUITE_HEADLESS is not set; run through the harness");
	return headlessCommands(binary);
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
			const folder = mkdtempSync(join(tmpdir(), "suite-interface-"));
			const log = join(folder, "commands.log");
			let app: NativeApp | undefined;
			try {
				app = await NativeApp.launch({
					args: plan.open.map((name) => fixturePath(plan.project, name)),
					env: { SUITE_COMMAND_LOG: log, SUITE_SETUP: JSON.stringify(plan.setup) },
				});
				const implemented = await implementedCommands().catch(() => null);
				await use({ app, log, implemented });
			} finally {
				// The app writes the log, so its home and the log's folder go once it has ended.
				if (app !== undefined) {
					await app.kill().catch(() => undefined);
					await removeHome(app.home).catch(() => undefined);
				}
				await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(
					() => undefined,
				);
			}
		},
		{ scope: "worker" },
	],
});

test.describe.configure({ mode: "parallel" });

// A check that fails while it listens leaves its recorder running.
test.afterEach(() => stopRecorders());

test("the headless binary lists its commands", ({ shared }) => {
	expect(
		shared.implemented,
		"target/native/release/headless answers the commands request",
	).not.toBeNull();
});

async function reach(app: NativeApp, target: Target): Promise<NativeLocator> {
	const [first, ...submenus] = target.menu;
	if (first !== undefined) {
		await app.getByRole("button", { name: first }).click();
		for (const name of submenus) await app.getByRole("menuitem", { name }).click();
	}
	const scope = target.dialog ? app.getByRole("dialog", { name: target.dialog }) : app;
	return scope.getByRole(target.role as Role, { name: target.name });
}

function keys(spec: string): string {
	return spec
		.split("+")
		.map((part) => (part === "Ctrl" ? "ControlOrMeta" : part))
		.join("+");
}

/** How long a control that plays audio is listened to, and the quietest peak that counts as sound. */
const LISTEN_MS = 700;
const AUDIBLE_PEAK = 0.01;

/** Expects the session's playback device to have played sound since `recording` started. */
async function expectSound(recording: Recording, what: string): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, LISTEN_MS));
	const audio = await recording.stop();
	const peak = audio.channels.reduce(
		(most, samples) => samples.reduce((loudest, x) => Math.max(loudest, Math.abs(x)), most),
		0,
	);
	expect(peak, `${what} is heard on the playback device`).toBeGreaterThan(AUDIBLE_PEAK);
}

async function activate(control: NativeLocator, role: string): Promise<void> {
	if (role === "textbox") {
		await control.fill("Interface check");
	} else if (role === "slider" || role === "spinbutton") {
		await control.press("Right");
	} else if (role === "combobox") {
		await control.click();
		await input.press("Down");
		await input.press("Return");
	} else {
		await control.click();
	}
}

for (const check of plan.checks) {
	test(check.title, async ({ shared }) => {
		const { app, log } = shared;
		const implemented = shared.implemented ?? [];
		test.skip(shared.implemented === null, "the headless binary does not answer");
		test.skip(
			!["open", "save"].includes(check.command) && !implemented.includes(check.command),
			`${check.command} is not implemented`,
		);
		test.skip(
			!check.built && !check.requires.some((id) => implemented.includes(id)),
			"its feature is not built",
		);
		// The system's file dialog is outside the app; validation already covers opening files.
		test.skip(check.chooser, "opens the system's file dialog");
		await input.press("Escape");
		await input.press("Escape");
		const before = logged(log).length;
		const recording = check.sounds ? await recordOutput() : undefined;
		if (check.kind === "shortcut") {
			const focus = check.focus
				? app.getByRole(check.focus.role as Role, { name: check.focus.name })
				: app.window();
			await focus.press(keys(check.keys ?? ""));
		} else {
			if (check.opener) await (await reach(app, check.opener)).click();
			const control = await reach(app, check.target as Target);
			await control.waitFor("attached");
			if (!(await control.isEnabled())) {
				test.info().annotations.push({ type: "disabled", description: "present, not enabled" });
				return;
			}
			await activate(control, check.target?.role ?? "button");
		}
		await expect
			.poll(() => logged(log).slice(before), { message: `${check.command} runs`, timeout: 5_000 })
			.toContain(check.command);
		if (recording) await expectSound(recording, check.title);
	});
}
