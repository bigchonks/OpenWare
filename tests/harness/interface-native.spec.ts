import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	fixturePath,
	input,
	NativeApp,
	type Recording,
	type Role,
	recordOutput,
	removeHome,
	setWaitTimeout,
	stopRecorders,
} from "@openware/e2e/native";
import { test as base, expect } from "@playwright/test";
import { PSEUDO, pseudo } from "../../packages/tool-sdk/src/text.ts";
import {
	activate,
	type McpClient,
	mcpClient,
	reach,
	type Target,
} from "./interface-native-support.ts";
import { expectRuns, headlessCommands, used } from "./interface-support.ts";

// The owner's interface check of a native tool: the plan of interface-check.spec.ts, run against the
// release binary over the accessibility bus. The app opens the plan's files from its command line,
// runs the setup commands in OPENWARE_SETUP and records each command it runs in OPENWARE_COMMAND_LOG. One
// app serves a worker's checks; a failed check starts a fresh worker and so a fresh app.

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

const plan = JSON.parse(readFileSync(process.env.OPENWARE_INTERFACE_PLAN ?? "", "utf8")) as Plan;

/** The command of a native spec's agents feature that lets agents into the open window. */
const AGENTS_SWITCH = "agents.allow";

/** The commands the build implements, from its headless binary. */
async function implementedCommands(): Promise<string[]> {
	const binary = process.env.OPENWARE_HEADLESS;
	if (!binary) throw new Error("OPENWARE_HEADLESS is not set; run through the harness");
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
			const folder = mkdtempSync(join(tmpdir(), "openware-interface-"));
			const log = join(folder, "commands.log");
			let app: NativeApp | undefined;
			try {
				app = await NativeApp.launch({
					args: plan.open.map((name) => fixturePath(plan.project, name)),
					env: { OPENWARE_COMMAND_LOG: log, OPENWARE_SETUP: JSON.stringify(plan.setup) },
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
async function expectSound(recording: Recording, what: string, listen = LISTEN_MS): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, listen));
	const audio = await recording.stop();
	const peak = audio.channels.reduce(
		(most, samples) => samples.reduce((loudest, x) => Math.max(loudest, Math.abs(x)), most),
		0,
	);
	expect(peak, `${what} is heard on the playback device`).toBeGreaterThan(AUDIBLE_PEAK);
}

/** A minute of a 440 Hz tone at 48,000 Hz, mono, as a WAV file: long, and at another rate than the fixtures'. */
function otherRateTone(): Buffer {
	const [rate, seconds] = [48_000, 60];
	const data = Buffer.alloc(rate * seconds * 2);
	for (let frame = 0; frame < rate * seconds; frame++) {
		data.writeInt16LE(Math.round(16_000 * Math.sin((2 * Math.PI * 440 * frame) / rate)), frame * 2);
	}
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVEfmt ", 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(data.length, 40);
	return Buffer.concat([header, data]);
}

/** How soon playback has to be heard when a track has to be resampled first. */
const START_LIMIT_MS = 2_000;

// A build that is listened to also has to start playing at once when the project holds a long
// track at another sample rate: preparing the audio may not hold up the interface or the sound.
const sounding = plan.checks.find((check) => check.sounds && check.kind === "control");
if (sounding) {
	test("playback starts at once when a track has another sample rate", async () => {
		setWaitTimeout();
		const folder = mkdtempSync(join(tmpdir(), "openware-rates-"));
		const other = join(folder, "other-rate.wav");
		writeFileSync(other, otherRateTone());
		let app: NativeApp | undefined;
		try {
			app = await NativeApp.launch({
				args: [...plan.open.map((name) => fixturePath(plan.project, name)), other],
			});
			const control = await reach(app, sounding.target as Target);
			await control.waitFor("attached");
			const recording = await recordOutput();
			await control.click();
			await expectSound(
				recording,
				`${sounding.title}, within ${START_LIMIT_MS / 1000} seconds with a minute of audio at another sample rate open,`,
				START_LIMIT_MS,
			);
		} finally {
			if (app !== undefined) {
				await app.kill().catch(() => undefined);
				await removeHome(app.home).catch(() => undefined);
			}
			await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(
				() => undefined,
			);
		}
	});
}

// A build with the agents switch lets an agent work in its open window (docs/agents.md): the
// program, started as an MCP server beside the open app, runs a command there and pictures the
// window. The app and the server share a folder of their own for the connection.
/** The controls in view as the tool opens, with nothing to open first, that fixed words name. */
function inView(implemented: string[]): Target[] {
	const targets = plan.checks.flatMap((check) => {
		const built = check.built || check.requires.some((id) => implemented.includes(id));
		const runs = implemented.includes(check.command) && built;
		return check.kind === "control" && check.target && !check.opener && runs ? [check.target] : [];
	});
	return targets.filter(
		(target) => target.menu.length === 0 && !target.dialog && !target.name.includes("<"),
	);
}

// A tool that has a language command (docs/languages.md) is opened once more in the
// pseudo-language, which no catalog is written for: the source's text, accented and in brackets.
// A control that keeps its plain name there did not take it from the catalog, so it would stay
// in English in every language.
test("the interface follows the person's language", async () => {
	setWaitTimeout();
	const implemented = await implementedCommands().catch(() => [] as string[]);
	const switches = implemented.some((command) => command.endsWith(".language"));
	test.skip(!switches, "the tool has no language command yet");
	const folder = mkdtempSync(join(tmpdir(), "openware-language-"));
	let app: NativeApp | undefined;
	try {
		app = await NativeApp.launch({
			args: plan.open.map((name) => fixturePath(plan.project, name)),
			env: {
				OPENWARE_LANGUAGE: PSEUDO,
				OPENWARE_COMMAND_LOG: join(folder, "commands.log"),
				OPENWARE_SETUP: JSON.stringify(plan.setup),
			},
		});
		const named = (target: Target, name: string) =>
			(app as NativeApp).getByRole(target.role as Role, { name });
		const targets = inView(implemented);
		// The window is up once the first control is found under either of its names.
		const [first] = targets;
		if (first !== undefined) {
			await expect
				.poll(
					async () =>
						(await named(first, first.name).count()) +
						(await named(first, pseudo(first.name)).count()),
					{ timeout: 30_000 },
				)
				.toBeGreaterThan(0);
		}
		const plain: string[] = [];
		for (const target of targets) {
			if ((await named(target, pseudo(target.name)).count()) === 0) {
				plain.push(`${target.role} ${target.name}`);
			}
		}
		const what = `In the language ${PSEUDO}, these controls are not named from the catalog (openware_native::text::t), where ${pseudo("Open")} stands for Open`;
		expect(plain, what).toEqual([]);
	} finally {
		if (app !== undefined) {
			await app.kill().catch(() => undefined);
			await removeHome(app.home).catch(() => undefined);
		}
		await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(
			() => undefined,
		);
	}
});

test("an agent works in the open window", async () => {
	setWaitTimeout();
	const implemented = await implementedCommands().catch(() => [] as string[]);
	test.skip(!implemented.includes(AGENTS_SWITCH), `${AGENTS_SWITCH} is not implemented`);
	const binary = process.env.OPENWARE_NATIVE_APP ?? "";
	const folder = mkdtempSync(join(tmpdir(), "openware-agents-"));
	const log = join(folder, "commands.log");
	const env = { OPENWARE_AGENT_HOME: join(folder, "agent") };
	const setup = [...plan.setup, { command: AGENTS_SWITCH, args: { on: true } }];
	let app: NativeApp | undefined;
	let client: McpClient | undefined;
	try {
		app = await NativeApp.launch({
			args: plan.open.map((name) => fixturePath(plan.project, name)),
			env: { ...env, OPENWARE_COMMAND_LOG: log, OPENWARE_SETUP: JSON.stringify(setup) },
		});
		// The window starts listening within a second of the switch.
		await expect
			.poll(() => existsSync(join(env.OPENWARE_AGENT_HOME, "agent.json")), { timeout: 15_000 })
			.toBe(true);
		client = mcpClient(binary, folder, env);
		await client.request("initialize", { protocolVersion: "2025-06-18", capabilities: {} });
		const { tools } = (await client.request("tools/list")) as { tools: { name: string }[] };
		expect(
			tools.map((tool) => tool.name),
			"the server works in the open window, which it can picture",
		).toContain("screenshot");
		const [step] = plan.setup;
		if (step !== undefined) {
			const before = logged(log).filter((command) => command === step.command).length;
			const ran = await client.call("run", { command: step.command, args: step.args ?? {} });
			expect(ran.failed, `${step.command} from the agent: ${ran.text ?? ""}`).toBe(false);
			expect(
				logged(log).filter((command) => command === step.command).length,
				`${step.command} ran in the open window`,
			).toBe(before + 1);
		}
		const picture = await client.call("screenshot");
		expect([picture.type, picture.failed], "a picture of the window").toEqual(["image", false]);
		const png = Buffer.from(picture.data ?? "", "base64");
		expect(png.subarray(1, 4).toString(), "the picture is a PNG file").toBe("PNG");
		expect(png.length, "the picture's size in bytes").toBeGreaterThan(1000);
	} finally {
		client?.close();
		if (app !== undefined) {
			await app.kill().catch(() => undefined);
			await removeHome(app.home).catch(() => undefined);
		}
		await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(
			() => undefined,
		);
	}
});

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
			await activate(control, check.target?.role ?? "button", async () =>
				logged(log).slice(before).includes(check.command),
			);
		}
		await expectRuns(() => logged(log).slice(before), check.command, used(check));
		if (recording) await expectSound(recording, check.title);
	});
}
