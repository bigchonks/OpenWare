import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test as base, expect } from "@playwright/test";
import {
	fixturePath,
	input,
	NativeApp,
	type NativeLocator,
	type Role,
	setWaitTimeout,
} from "@suite/e2e/native";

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
	const child = spawn(binary, [], { stdio: "pipe" });
	const lines = createInterface({ input: child.stdout });
	const answer = new Promise<string[]>((resolve, reject) => {
		lines.once("line", (line) => {
			const response = JSON.parse(line) as { ok: boolean; result?: string[]; error?: string };
			if (response.ok) resolve(response.result ?? []);
			else reject(new Error(response.error));
		});
		child.once("exit", () => reject(new Error("the headless binary exited")));
		// A binary that is not built yet fails to start, and the write to it fails with it.
		child.once("error", reject);
		child.stdin.on("error", reject);
	});
	child.stdin.write(`${JSON.stringify({ id: 1, op: "commands" })}\n`);
	try {
		return await answer;
	} finally {
		child.kill();
	}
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
			const log = join(mkdtempSync(join(tmpdir(), "suite-interface-")), "commands.log");
			const app = await NativeApp.launch({
				args: plan.open.map((name) => fixturePath(plan.project, name)),
				env: { SUITE_COMMAND_LOG: log, SUITE_SETUP: JSON.stringify(plan.setup) },
			});
			try {
				const implemented = await implementedCommands().catch(() => null);
				await use({ app, log, implemented });
			} finally {
				await app.kill().catch(() => undefined);
			}
		},
		{ scope: "worker" },
	],
});

test.describe.configure({ mode: "parallel" });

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
	});
}
