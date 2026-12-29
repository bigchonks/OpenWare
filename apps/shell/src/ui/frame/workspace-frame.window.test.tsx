import { afterEach, beforeEach, expect, it, type MockInstance, vi } from "vitest";

// The first mount loads the whole frame and its dialogs, which takes a while on a busy machine.
vi.setConfig({ testTimeout: 20_000 });

const ADA = { id: "u", displayName: "Ada Lovelace", plan: "free" };

vi.mock("../../releases.ts", () => ({
	releases: {
		find: (id: string) =>
			id === "viewer" ? { id: "viewer", name: "Viewer", project: "viewer" } : undefined,
		tools: () => [],
	},
}));

const SITE = "https://openware.example";
const TOKEN = "c0ffee";
const UPDATE = {
	version: "0.1.1",
	size: 15_728_640,
	installable: true,
	page: `${SITE}/apps/viewer`,
	changes: [
		{ version: "0.1.1", date: "2026-11-28T10:00:00Z", added: ["Zoom"], fixed: ["A crash"] },
		{ version: "0.1.0", date: "2026-11-20T10:00:00Z", added: [], fixed: [] },
	],
};

let signedIn = false;
let online = true;
/** What the program says about itself, which a test changes as the program would. */
let said: { site: string | null; channel: string; channels: string[]; updates: object };
let unmarked: string[];
let posted: [string, string | null][];
let opened: MockInstance<typeof window.open>;
let dispose = () => {};

const updates = (extra: object = {}) => ({
	supported: true,
	automatic: false,
	ready: null,
	state: "idle",
	checked: false,
	available: null,
	progress: null,
	problem: null,
	...extra,
});

const program = () => Response.json({ app: "viewer", name: "Viewer", version: "0.1.0", ...said });

/** The program: its own state under /window, and the website's accounts under /api. */
async function answer(url: string, init: RequestInit = {}): Promise<Response> {
	if (new Headers(init.headers).get("X-Openware-Window") !== TOKEN) {
		unmarked.push(url);
		return new Response(null, { status: 403 });
	}
	if (init.method === "POST") posted.push([url, typeof init.body === "string" ? init.body : null]);
	if (url === "/window/updates/check") said.updates = updates({ checked: true });
	if (url === "/window/updates/automatic")
		said.updates = updates({ automatic: String(init.body).includes("true") });
	if (url === "/window/updates/install")
		said.updates = updates({
			state: "installing",
			available: UPDATE,
			progress: { received: 5_242_880, total: 15_728_640 },
		});
	if (url === "/window/channel") said.channel = JSON.parse(String(init.body)).channel;
	if (url.startsWith("/window/")) return program();
	if (!online)
		return Response.json(
			{ error: { code: "UNAVAILABLE", message: "No connection" } },
			{ status: 503 },
		);
	if (url === "/api/auth/logout") {
		signedIn = false;
		return new Response(null, { status: 204 });
	}
	if (url === "/api/auth/app/session") signedIn = true;
	return Response.json({ user: signedIn ? ADA : null });
}

beforeEach(() => {
	signedIn = false;
	online = true;
	said = { site: SITE, channel: "stable", channels: ["stable", "preview"], updates: updates() };
	unmarked = [];
	posted = [];
	vi.stubGlobal("openwareWindow", Object.freeze({ app: "viewer", version: "0.1.0", token: TOKEN }));
	vi.stubGlobal("fetch", vi.fn(answer));
	opened = vi.spyOn(window, "open").mockReturnValue(null);
	vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
	Object.assign(HTMLDialogElement.prototype, {
		showModal(this: HTMLDialogElement) {
			this.open = true;
		},
		close(this: HTMLDialogElement) {
			this.open = false;
		},
	});
	history.replaceState(null, "", "/t/viewer");
});
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	history.replaceState(null, "", "/");
	// Every request of a window carries its token, whatever the test did.
	expect(unmarked).toEqual([]);
});

/** The workspace of the app `viewer` in its desktop window, with the shell's dialogs. */
async function mount() {
	vi.resetModules();
	const [
		{ render },
		{ WindowFrame },
		{ ModalHost },
		{ account },
		{ modalState },
		{ program: shown },
		{ toastState },
	] = await Promise.all([
		import("solid-js/web"),
		import("./workspace-frame.tsx"),
		import("../modal-host.tsx"),
		import("../../services/account.ts"),
		import("../../services/modal.ts"),
		import("../../services/window-program.ts"),
		import("../../services/toasts.ts"),
	]);
	dispose = render(
		() => (
			<>
				<WindowFrame name="Viewer">app</WindowFrame>
				<ModalHost />
			</>
		),
		document.body,
	);
	await account.refresh();
	await vi.waitFor(() => expect(shown.loaded()).toBe(true));
	const { openSignIn, signOut } = await import("../../services/sign-in.ts");
	const about = () => void modalState.open({ kind: "window-about" });
	return { account, modalState, shown, toastState, openSignIn, signOut, about };
}

/** Has the program say that its state changed, and waits until the page has read it. */
async function changed(shown: { state: () => unknown }, next: object): Promise<void> {
	said.updates = next;
	const before = shown.state();
	window.dispatchEvent(new Event("openware-window-state"));
	await vi.waitFor(() => expect(shown.state()).not.toBe(before));
}

const control = (label: string) =>
	[...document.querySelectorAll<HTMLElement>("button, a")].find(
		(candidate) => candidate.textContent?.trim() === label,
	);
const addresses = () => opened.mock.calls.map(([address]) => String(address));

it("shows the app with no bar, no link and no control but the assistant's", async () => {
	await mount();
	const workspace = document.querySelector(".workspace") as HTMLElement;
	expect(workspace.hasAttribute("data-window")).toBe(true);
	expect(document.querySelector(".workspace-bar")).toBeNull();
	expect(document.querySelector("header")).toBeNull();
	const controls = [...workspace.querySelectorAll("button, a, select")];
	expect(controls.map((found) => found.textContent)).toEqual(["Assistant"]);
	// The page still has its heading, for a screen reader.
	const heading = workspace.querySelector("h1") as HTMLElement;
	expect([heading.textContent, heading.className]).toEqual(["Viewer", "visually-hidden"]);
	expect(document.getElementById("content")?.textContent).toBe("app");
});

it("signs in through the browser, and signs out again", async () => {
	const { account, modalState, openSignIn, signOut, toastState } = await mount();
	const signing = openSignIn();
	await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
	const asked = new URL(addresses()[0] ?? "");
	expect(asked.origin).toBe(SITE);
	expect(asked.pathname).toBe("/account/app");
	expect(asked.searchParams.get("app")).toBe("viewer");
	expect(asked.searchParams.get("challenge")).toMatch(/^[0-9a-f]{64}$/);

	const dialog = document.querySelector("dialog") as HTMLDialogElement;
	expect(dialog.dataset.kind).toBe("window-sign-in");
	expect(document.getElementById("modal-title")?.textContent).toBe(
		"Finish signing in in your browser",
	);
	expect(dialog.querySelector('[role="status"]')?.textContent).toBe("Waiting for your browser...");
	const again = control("Open browser again") as HTMLButtonElement;
	expect(document.activeElement).toBe(again);
	again.click();
	expect(addresses()[1]).toBe(addresses()[0]);

	window.dispatchEvent(
		new CustomEvent("openware-window-sign-in", { detail: { error: "timeout" } }),
	);
	expect(dialog.querySelector('[role="alert"]')?.textContent).toBe(
		"The sign-in took too long. Try again.",
	);
	expect(dialog.querySelector('[role="status"]')?.textContent).toBe("");
	// The same button, so the keyboard stays where it was.
	expect(again.textContent).toBe("Try again");
	expect(again.getAttribute("aria-describedby")).toBe("window-sign-in-error");
	again.click();
	await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(3));
	expect(dialog.querySelector('[role="alert"]')).toBeNull();

	window.dispatchEvent(new CustomEvent("openware-window-sign-in", { detail: { code: "w.code" } }));
	await vi.waitFor(() => expect(modalState.current()).toBeUndefined());
	expect(await signing).toBe(true);
	expect(account.state().user).toEqual(ADA);
	expect(toastState.toasts().map((toast) => toast.message)).toEqual(["Signed in as Ada Lovelace"]);

	await signOut();
	expect(account.state().status).toBe("signed-out");
	expect(toastState.toasts().at(-1)?.message).toBe("Signed out");
});

it("cancels the sign-in from the dialog", async () => {
	const { account, modalState, openSignIn } = await mount();
	const signing = openSignIn();
	await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
	control("Cancel")?.click();
	await vi.waitFor(() => expect(modalState.current()).toBeUndefined());
	expect(await signing).toBe(false);
	window.dispatchEvent(new CustomEvent("openware-window-sign-in", { detail: { code: "w.late" } }));
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(account.state().status).toBe("signed-out");
});

it("names the account in the cloud's dialog, with the way to it and Sign out", async () => {
	signedIn = true;
	const { account, modalState } = await mount();
	const { appSource } = await import("../../services/source.ts");
	const source = appSource({ name: "Viewer", project: "viewer" });
	const chosen = modalState.open({ kind: "open-files", source, accept: [], multiple: false });
	const line = await vi.waitFor(() => {
		const found = document.querySelector<HTMLElement>(".cloud-account");
		expect(found).not.toBeNull();
		return found as HTMLElement;
	});
	expect(line.querySelector(".cloud-account__who")?.textContent).toBe("Signed in as Ada Lovelace");
	const manage = control("Manage account") as HTMLAnchorElement;
	expect(manage.title).toBe("Opens in your browser");
	expect(manage.getAttribute("href")).toBe(`${SITE}/account`);
	manage.click();
	expect(addresses()).toEqual([`${SITE}/account`]);
	expect(location.pathname).toBe("/t/viewer");

	control("Sign out")?.click();
	expect(await chosen).toBeNull();
	await vi.waitFor(() => expect(account.state().status).toBe("signed-out"));
	expect(modalState.current()).toBeUndefined();
});

const dialog = () => document.querySelector("dialog") as HTMLDialogElement;
const status = () => dialog().querySelector('[role="status"]')?.textContent?.trim();

it("shows the version, checks for updates and says when there are none", async () => {
	const { modalState, about } = await mount();
	about();
	await vi.waitFor(() => expect(dialog().dataset.kind).toBe("window-about"));
	expect(document.getElementById("modal-title")?.textContent).toBe("About Viewer");
	expect(document.getElementById("modal-message")?.textContent).toBe("Version 0.1.0");
	expect(status()).toBe("");
	const check = control("Check for Updates") as HTMLButtonElement;
	expect(document.activeElement).toBe(check);
	expect(control("Update and Restart")).toBeUndefined();
	check.click();
	await vi.waitFor(() => expect(status()).toBe("Viewer is up to date."));
	expect(posted).toEqual([["/window/updates/check", null]]);
	control("Close")?.click();
	await vi.waitFor(() => expect(modalState.current()).toBeUndefined());
});

it("tells of a newer version once, in a notice that stays, and installs it from there", async () => {
	const { shown, toastState } = await mount();
	await changed(shown, updates({ checked: true, available: UPDATE }));
	const notices = () => toastState.toasts();
	expect(notices().map((toast) => [toast.message, toast.sticky, toast.action?.label])).toEqual([
		["Version 0.1.1 of Viewer is available", true, "Show update"],
	]);
	await changed(shown, updates({ checked: true, available: { ...UPDATE } }));
	expect(notices()).toHaveLength(1);

	notices()[0]?.action?.run();
	await vi.waitFor(() => expect(status()).toBe("Version 0.1.1 is available, 15 MB."));
	const changes = dialog().querySelector(".window-about__changes") as HTMLElement;
	expect([...changes.querySelectorAll("h3, h4, li, p")].map((line) => line.textContent)).toEqual([
		"Version 0.1.1",
		"New",
		"Zoom",
		"Fixed",
		"A crash",
		"Version 0.1.0",
		"No listed changes.",
	]);
	const install = control("Update and Restart") as HTMLButtonElement;
	expect(document.activeElement).toBe(install);
	install.click();
	await vi.waitFor(() => expect(status()).toContain("Installing version 0.1.1..."));
	expect(status()).toContain("5 MB of 15 MB");
	const meter = dialog().querySelector("progress") as HTMLProgressElement;
	expect([meter.value, meter.max]).toEqual([5_242_880, 15_728_640]);
	expect(dialog().querySelector(".window-about__changes")).toBeNull();
	// The buttons stay, so the keyboard does too, and a second press starts nothing.
	expect(install.getAttribute("aria-disabled")).toBe("true");
	install.click();
	control("Check for Updates")?.click();
	expect(posted).toEqual([["/window/updates/install", null]]);

	await changed(shown, updates({ available: UPDATE, problem: "The download could not be saved." }));
	expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(
		"The download could not be saved.",
	);
	expect(install.getAttribute("aria-disabled")).toBe("false");
});

it("says nothing of a version that installs by itself, and that it is ready in About", async () => {
	const { shown, toastState, about } = await mount();
	await changed(shown, updates({ automatic: true, available: UPDATE }));
	expect(toastState.toasts()).toEqual([]);
	await changed(shown, updates({ automatic: true, checked: true, ready: "0.1.1" }));
	expect(toastState.toasts()).toEqual([]);
	about();
	await vi.waitFor(() =>
		expect(status()).toBe("Version 0.1.1 is installed. It starts the next time you open Viewer."),
	);
	expect(control("Check for Updates")).toBeUndefined();
	control("Restart Now")?.click();
	expect(posted).toEqual([["/window/updates/install", null]]);
});

it("lets people choose to be asked before an update", async () => {
	said.updates = updates({ automatic: true });
	const { about } = await mount();
	about();
	const box = () => dialog().querySelector<HTMLInputElement>(".window-about__check input");
	await vi.waitFor(() => expect(box()?.checked).toBe(true));
	expect(box()?.labels?.[0]?.textContent).toBe("Install updates automatically");
	box()?.click();
	await vi.waitFor(() => expect(posted).toEqual([["/window/updates/automatic", '{"on":false}']]));
	await vi.waitFor(() => expect(box()?.checked).toBe(false));
});

it("sends people to the download page for an update it cannot install itself", async () => {
	const { shown, toastState } = await mount();
	await changed(shown, updates({ checked: true, available: { ...UPDATE, installable: false } }));
	toastState.toasts()[0]?.action?.run();
	await vi.waitFor(() => expect(control("Open download page")).toBeDefined());
	expect(control("Update and Restart")).toBeUndefined();
	const page = control("Open download page") as HTMLButtonElement;
	expect(page.title).toBe("Opens in your browser");
	page.click();
	expect(addresses()).toEqual([`${SITE}/apps/viewer`]);
});

it("says so in a build that cannot update itself", async () => {
	said.updates = updates({ supported: false });
	said.channels = ["stable"];
	const { about } = await mount();
	about();
	await vi.waitFor(() => expect(status()).toBe("Updates are not available in this build."));
	expect(control("Check for Updates")).toBeUndefined();
	expect(dialog().querySelector("select")).toBeNull();
	expect(control("Close")).toBeDefined();
});

it("follows another update channel and loads the window again", async () => {
	const reload = vi.fn();
	const { about } = await mount();
	vi.stubGlobal("location", { ...location, href: location.href, reload });
	about();
	await vi.waitFor(() => expect(dialog().querySelector("select")).not.toBeNull());
	const select = dialog().querySelector("select") as HTMLSelectElement;
	expect(select.labels?.[0]?.querySelector("span")?.textContent).toBe("Update channel");
	expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
		["stable", "Stable"],
		["preview", "Preview"],
	]);
	expect(select.value).toBe("stable");
	expect(document.getElementById(select.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
		"Preview gets new versions before Stable does. The window loads again when you change it.",
	);
	select.value = "preview";
	select.dispatchEvent(new Event("change", { bubbles: true }));
	await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
	expect(posted).toEqual([["/window/channel", JSON.stringify({ channel: "preview" })]]);
});
