import { appendFileSync, readFileSync } from "node:fs";
import {
	test as base,
	devices,
	expect,
	type Frame,
	type FrameLocator,
	type Locator,
	type Page,
} from "@playwright/test";
import { PSEUDO, pseudo } from "../../packages/tool-sdk/src/text.ts";
import { expectRuns, soon, used, within } from "./interface-support.ts";
import { dialogMisfits, type Named, phoneProblems } from "./phone-support.ts";

// The owner's interface check of a browser tool, run on a round's winner and in the sim's full test,
// never in validation. It reads a plan that the harness writes from the spec (OPENWARE_INTERFACE_PLAN):
// for each control that runs a command, and each shortcut, one test that sets the tool up through
// its headless session, uses the control or presses the keys, and expects the command to run.
// The project named phone does the same with a finger on a small screen, leaves out the shortcuts,
// and also sees whether the tool and its dialogs fit there.
// Requests to origins other than the shell's and the tools' are recorded in OPENWARE_SECURITY_OUT.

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
	/** Whether the build meets one of the feature's criteria or bugs. */
	built: boolean;
	/** Whether every browser and the phone run it. Any other runs in Chromium alone. */
	everywhere: boolean;
	/** The commands of the check's feature: it also runs once the build implements one of them. */
	requires: string[];
	target?: Target;
	opener?: Target;
	keys?: string;
	/** The control that holds the focus while the shortcut is pressed. */
	focus?: { role: string; name: string } | null;
}

/** Every tool's session opens and saves, so a control running one of these is checked once its
 * feature is built. */
const BUILT_IN = ["open", "save"];

interface Plan {
	tool: string;
	project: string;
	open: string[];
	setup: { command: string; args?: Record<string, unknown> }[];
	/** The part of the tool that holds the work, when the spec names it. */
	workspace?: Named | null;
	checks: Check[];
}

interface Finding {
	kind: string;
	detail: string;
}

interface Shared {
	page: Page;
	/** Whether this is a phone, used with a finger. */
	phone: boolean;
	frame: Frame;
	tool: FrameLocator;
	/** The commands the build implements, or null when its interface registers no session or the
	 * session does not get through the plan's setup in time. */
	implemented: string[] | null;
	/** What the session has to do, which it did not when `implemented` is null. */
	unmet: string;
	findings: Finding[];
}

/** How long the session has to open the plan's files and run its setup before the first check. A
 * session that never settles then costs this once for each worker, not a test's time limit for
 * every check. */
const PREPARE_LIMIT_MS = 30_000;

type Role = Parameters<FrameLocator["getByRole"]>[0];

const plan = JSON.parse(readFileSync(process.env.OPENWARE_INTERFACE_PLAN ?? "", "utf8")) as Plan;
const origin = (JSON.parse(process.env.OPENWARE_ORIGINS ?? "[]") as string[])[0] ?? "";

/** WebKit keeps the site's own print frame from loading, and the site then prints pictures. */
const PRINT_FRAME = `Refused to load blob:${origin}/`;
const allowedPorts = new Set((process.env.OPENWARE_ALLOWED_PORTS ?? "").split(",").filter(Boolean));
const files = plan.open.map((name) => ({
	name,
	base64: readFileSync(`product/fixtures/${plan.project}/${name}`).toString("base64"),
}));

function outside(url: string): boolean {
	const parsed = new URL(url);
	if (["data:", "blob:", "about:"].includes(parsed.protocol)) return false;
	return !(parsed.hostname.endsWith("localhost") && allowedPorts.has(parsed.port));
}

async function registered(frame: Frame): Promise<boolean> {
	return await frame
		.waitForFunction(() => "__openwareSession" in globalThis, undefined, { timeout: 15_000 })
		.then(() => true)
		.catch(() => false);
}

/** Seeds the tool through its session and returns the commands it implements. */
async function prepare(frame: Frame): Promise<string[]> {
	return await frame.evaluate(
		async ({ files, setup }) => {
			interface Session {
				open(files: { name: string; bytes: Uint8Array }[]): Promise<void>;
				run(command: string, args: Record<string, unknown>): Promise<unknown>;
				commands(): string[];
			}
			const scope = globalThis as unknown as {
				__openwareSession: Session;
				__openwareCommands: string[];
			};
			const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
			if (files.length > 0) {
				await scope.__openwareSession.open(
					files.map((file) => ({ name: file.name, bytes: decode(file.base64) })),
				);
			}
			// Setup steps the build does not implement yet are left out.
			const implemented = scope.__openwareSession.commands();
			for (const step of setup) {
				if (implemented.includes(step.command)) {
					await scope.__openwareSession.run(step.command, step.args ?? {});
				}
			}
			scope.__openwareCommands.length = 0;
			return scope.__openwareSession.commands();
		},
		{ files, setup: plan.setup },
	);
}

const PEER_CONNECTION = "openware-check: peer connection";

/**
 * Has the page say `message` on its console whenever it makes a peer connection. No request shows
 * one, no tool needs one, and only Chromium keeps one inside the tool's own origin.
 */
function reportPeerConnections(message: string): void {
	const scope = globalThis as unknown as Record<string, unknown>;
	const say = console.debug.bind(console);
	for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) {
		const made = scope[name];
		if (typeof made !== "function") continue;
		scope[name] = new Proxy(made, {
			construct(target, args, newTarget) {
				say(message);
				return Reflect.construct(target, args, newTarget);
			},
		});
	}
}

/**
 * Playwright's WebKit leaves a mouse where a tap was, and a list that scrolls under it is hovered.
 * A phone has no mouse.
 */
function takeMouseAway(): void {
	for (const name of ["over", "enter", "out", "leave", "move"]) {
		const stop = (event: Event) => {
			if ((event as PointerEvent).pointerType === "mouse") event.stopImmediatePropagation();
		};
		window.addEventListener(`pointer${name}`, stop, true);
	}
}

/** Writes what `check` found to the record the winner check reads. */
function record(check: string, found: Finding[]): void {
	const out = process.env.OPENWARE_SECURITY_OUT;
	if (found.length > 0 && out) {
		appendFileSync(out, `${JSON.stringify({ test: check, findings: found })}\n`);
	}
}

// One pixel for each CSS pixel: the layout is the same, and three times as sharp takes far longer.
const { defaultBrowserType: _, ...iPhone } = devices["iPhone 13"];
const PHONE = { ...iPhone, deviceScaleFactor: 1 };

const test = base.extend<object, { shared: Shared }>({
	shared: [
		async ({ browser }, use, { project }) => {
			const phone = project.name === "phone";
			const context = await browser.newContext(phone ? PHONE : {});
			const page = await context.newPage();
			const findings: Finding[] = [];
			await context.addInitScript(reportPeerConnections, PEER_CONNECTION);
			if (phone) await context.addInitScript(takeMouseAway);
			page.on("request", (request) => {
				if (outside(request.url())) findings.push({ kind: "request", detail: request.url() });
			});
			page.on("console", (message) => {
				if (message.text() === PEER_CONNECTION) {
					findings.push({ kind: "request", detail: "a peer connection (WebRTC)" });
				} else if (message.text().startsWith(PRINT_FRAME)) {
					return;
				} else if (/Content Security Policy|Refused to/i.test(message.text())) {
					findings.push({ kind: "policy", detail: message.text().slice(0, 300) });
				}
			});
			await page.goto(`${origin}/t/${plan.tool}`);
			const element = await page.locator(`iframe[data-tool="${plan.tool}"]`).elementHandle();
			const frame = await element?.contentFrame();
			if (!frame) throw new Error("The tool's frame did not load");
			const tool = page.frameLocator(`iframe[data-tool="${plan.tool}"]`);
			let implemented: string[] | null = null;
			let unmet = "the interface calls trackSession from @openware/tool-sdk/headless";
			if (await registered(frame)) {
				implemented = await within(prepare(frame), PREPARE_LIMIT_MS);
				unmet = `the session opens the plan's files and runs its setup within ${PREPARE_LIMIT_MS / 1000} seconds`;
			}
			await use({ page, phone, frame, tool, implemented, unmet, findings });
			await context.close();
		},
		{ scope: "worker" },
	],
});

test.describe.configure({ mode: "parallel" });

test("the interface registers its headless session", ({ shared }) => {
	record("the tool opens", [...shared.findings]);
	expect(shared.implemented, shared.unmet).not.toBeNull();
});

type Scope = Pick<FrameLocator, "getByRole">;

/**
 * The control with that role and exact name. The spec lists every item of a menu as a menuitem, and
 * its rule for menus makes one that switches something a menuitemcheckbox and one of a set of
 * choices a menuitemradio, so a menu item is found under any of the three roles.
 */
function byRole(scope: Scope, role: string, name: string) {
	const named = { name, exact: true };
	if (role !== "menuitem") return scope.getByRole(role as Role, named);
	return scope
		.getByRole("menuitem", named)
		.or(scope.getByRole("menuitemcheckbox", named))
		.or(scope.getByRole("menuitemradio", named));
}

type Press = (control: Locator) => Promise<void>;
const click: Press = (control) => control.click();
const tap: Press = (control) => control.tap();

/** On a phone the menus are behind the Menu button. */
async function openMenuBar(tool: FrameLocator, first: Locator, press: Press): Promise<void> {
	const menu = tool.getByRole("button", { name: "Menu", exact: true });
	if (press === tap && !(await first.isVisible()) && (await menu.isVisible())) await press(menu);
}

/**
 * Opens the menus on the way to a control and returns it. A menu each track or item has, such as a
 * Track menu, is opened on the first one.
 */
async function reach(tool: FrameLocator, target: Target, press: Press) {
	const [first, ...submenus] = target.menu;
	if (first !== undefined) {
		const button = tool.getByRole("button", { name: first, exact: true }).first();
		await openMenuBar(tool, button, press);
		await press(button);
		for (const name of submenus) await press(byRole(tool, "menuitem", name));
	}
	const scope = target.dialog
		? tool.getByRole("dialog", { name: target.dialog, exact: true })
		: tool;
	return byRole(scope, target.role, target.name);
}

/** Puts the keyboard focus where the shortcut works: on the spec's focus control, or else in the
 * tool's own document, away from any field an earlier check left it in. */
async function focusFor(frame: Frame, tool: FrameLocator, check: Check): Promise<void> {
	await frame.evaluate(() => {
		(document.activeElement as HTMLElement | null)?.blur();
		window.focus();
	});
	if (check.focus) {
		await tool.getByRole(check.focus.role as Role, { name: check.focus.name, exact: true }).focus();
	}
}

const PUNCTUATION: Record<string, string> = {
	",": "Comma",
	".": "Period",
	"/": "Slash",
	";": "Semicolon",
	"'": "Quote",
	"[": "BracketLeft",
	"]": "BracketRight",
	"\\": "Backslash",
	"-": "Minus",
	"=": "Equal",
	"`": "Backquote",
};

/** Spec keys, such as Ctrl+Shift+Z, as Playwright presses them. A character key is pressed by its
 * place on the keyboard (KeyZ, Digit1, Comma), so Shift gives what a real keyboard gives: Shift
 * and the comma key send "<", where Playwright's "Shift+," would send ",". */
function keys(spec: string): string {
	const parts = spec.split(/\+(?!$)/);
	const key = parts.pop() ?? "";
	let named = key;
	if (/^[A-Z]$/.test(key)) named = `Key${key}`;
	else if (/^[0-9]$/.test(key)) named = `Digit${key}`;
	else if (key in PUNCTUATION) named = PUNCTUATION[key] ?? key;
	return [...parts.map((part) => (part === "Ctrl" ? "ControlOrMeta" : part)), named].join("+");
}

/**
 * Uses a control as a person would: types into a text box, steps a slider with the Right arrow and
 * a number field with the Up arrow, picks from a list. A number field that Up does not change gets
 * the Right arrow as well, which tools built before this check used Up answer to.
 */
async function activate(
	control: Locator,
	role: string,
	press: Press,
	ran: () => Promise<boolean>,
): Promise<void> {
	if (role === "textbox") {
		await control.fill("Interface check");
		await control.press("Enter");
	} else if (role === "slider") {
		await control.focus();
		await control.press("ArrowRight");
	} else if (role === "spinbutton") {
		await control.focus();
		await control.press("ArrowUp");
		if (!(await soon(ran))) await control.press("ArrowRight");
	} else if (role === "combobox") {
		await control.focus();
		await control.press("ArrowDown");
		await control.press("Enter");
	} else {
		await press(control);
	}
}

/** Whether the build implements what a check uses, as far as it is built. */
function runs(check: Check, implemented: string[]): boolean {
	const known = BUILT_IN.includes(check.command) || implemented.includes(check.command);
	return known && (check.built || check.requires.some((id) => implemented.includes(id)));
}

/** The controls in view as the tool opens, with nothing to open first, that fixed words name. */
function inView(implemented: string[]): Target[] {
	const targets = plan.checks.flatMap((check) =>
		check.kind === "control" && check.target && !check.opener && runs(check, implemented)
			? [check.target]
			: [],
	);
	return targets.filter(
		(target) => target.menu.length === 0 && !target.dialog && !target.name.includes("<"),
	);
}

// A tool with catalogs (docs/languages.md) is opened once more with the shell in the
// pseudo-language, which no catalog is written for: the source's text, accented and in brackets.
// A control that keeps its plain name there did not take it from the catalog, so it would stay
// in English in every language.
test("the interface follows the shell's language", async ({ browser }) => {
	const context = await browser.newContext();
	await context.addInitScript((code) => {
		try {
			localStorage.setItem("openware.language", code);
		} catch {
			// The tool's own frame has no storage of the shell's; only the shell reads this.
		}
	}, PSEUDO);
	const page = await context.newPage();
	try {
		await page.goto(`${origin}/t/${plan.tool}`);
		const element = await page.locator(`iframe[data-tool="${plan.tool}"]`).elementHandle();
		const frame = await element?.contentFrame();
		if (!frame) throw new Error("The tool's frame did not load");
		const catalogs = await frame.evaluate(() =>
			fetch(new URL("locales/en.json", document.baseURI)).then(
				(response) => response.ok,
				() => false,
			),
		);
		test.skip(!catalogs, "the tool has no catalogs yet");
		test.skip(!(await registered(frame)), "the interface's session cannot be used");
		const implemented = (await within(prepare(frame), PREPARE_LIMIT_MS)) ?? [];
		const tool = page.frameLocator(`iframe[data-tool="${plan.tool}"]`);
		const plain: string[] = [];
		for (const target of inView(implemented)) {
			const shown = await byRole(tool, target.role, pseudo(target.name))
				.first()
				.waitFor({ state: "visible", timeout: 5_000 })
				.then(
					() => true,
					() => false,
				);
			if (!shown) plain.push(`${target.role} ${target.name}`);
		}
		const what = `In the language ${PSEUDO}, these controls are not named from the catalog (t), where ${pseudo("Open")} stands for Open`;
		expect(plain, what).toEqual([]);
	} finally {
		await context.close();
	}
});

/** A file chooser that opens next gets the plan's files, as a person would pick them. */
function pickFiles(page: Page): void {
	page.once("filechooser", (chooser) =>
		chooser.setFiles(plan.open.map((name) => `product/fixtures/${plan.project}/${name}`)),
	);
}

for (const check of plan.checks) {
	test(check.title, async ({ shared }, { project }) => {
		const first = project.name === "chromium";
		const { page, phone, frame, tool, findings } = shared;
		const press = phone ? tap : click;
		const implemented = shared.implemented ?? [];
		test.skip(!check.everywhere && !first, "the change does not touch its feature");
		test.skip(phone && check.kind === "shortcut", "a phone has no keys");
		test.skip(shared.implemented === null, "the interface's session cannot be used");
		test.skip(!runs(check, implemented), `${check.command} or its feature is not built`);
		const before = findings.length;
		const commands = () =>
			frame.evaluate(() => [
				...(globalThis as unknown as { __openwareCommands: string[] }).__openwareCommands,
			]);
		try {
			await page.keyboard.press("Escape");
			await page.keyboard.press("Escape");
			await prepare(frame);
			if (check.chooser) pickFiles(page);
			if (check.kind === "shortcut") {
				await focusFor(frame, tool, check);
				await page.keyboard.press(keys(check.keys ?? ""));
			} else {
				if (check.opener) await press(await reach(tool, check.opener, press));
				const control = await reach(tool, check.target as Target, press);
				await expect(control, "the control is in the interface").toBeVisible();
				if (!(await control.isEnabled())) {
					test.info().annotations.push({ type: "disabled", description: "present, not enabled" });
					return;
				}
				await activate(control, check.target?.role ?? "button", press, async () =>
					(await commands()).includes(check.command),
				);
			}
			await expectRuns(commands, check.command, used(check));
		} finally {
			record(check.title, findings.slice(before));
		}
	});
}

test("on a phone, the tool fits the screen and leaves room for the work", async ({ shared }) => {
	test.skip(shared.implemented === null, "the interface's session cannot be used");
	await prepare(shared.frame);
	expect(await phoneProblems(shared.page, shared.frame, plan.workspace ?? null)).toEqual([]);
});

/** One check for each dialog, which opens it. */
const dialogs = new Map(
	plan.checks.flatMap((check) =>
		check.everywhere && check.opener && check.target?.dialog
			? [[check.target.dialog, check] as const]
			: [],
	),
);

for (const [name, check] of dialogs) {
	test(`on a phone, the ${name} dialog fits the screen`, async ({ shared }) => {
		const { page, frame, tool, implemented } = shared;
		test.skip(implemented === null, "the interface's session cannot be used");
		test.skip(!runs(check, implemented ?? []), `${check.command} or its feature is not built`);
		await page.keyboard.press("Escape");
		await page.keyboard.press("Escape");
		await prepare(frame);
		if (check.chooser) pickFiles(page);
		const opener = await reach(tool, check.opener as Target, tap);
		test.skip(!(await opener.isEnabled()), "what opens it is not enabled");
		await tap(opener);
		await tool.getByRole("dialog", { name, exact: true }).waitFor();
		expect(await dialogMisfits(frame, name)).toEqual([]);
	});
}
