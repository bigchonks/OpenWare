import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ShellTool } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { sessionHref, sessions } from "../../services/sessions.ts";
import { sidebar } from "../../services/sidebar.ts";
import { AppFrame } from "./app-frame.tsx";

const { VIEWER, EDITOR } = vi.hoisted(() => ({
	VIEWER: {
		id: "viewer",
		name: "Viewer",
		project: "viewer",
		browser: true,
		capabilities: [],
	} as unknown as ShellTool,
	EDITOR: {
		id: "editor",
		name: "Editor",
		project: "editor",
		browser: true,
		capabilities: ["session.state"],
	} as unknown as ShellTool,
}));

vi.mock("../../releases.ts", () => ({
	releases: {
		find: (id: string) => [VIEWER, EDITOR].find((tool) => tool.id === id),
		tools: () => [VIEWER, EDITOR],
		status: () => "ready",
		environment: () => "staging",
	},
}));
vi.mock("../tool-page.tsx", () => ({
	ToolPage: (props: { tool: ShellTool }) => <p class="stub-app">{props.tool.name} app</p>,
}));

let user: object | null = null;
const answer = vi.fn(async (url: string) =>
	Response.json(String(url).includes("/work-sessions") ? [] : { user, assistant: true }),
);

let dispose = () => {};
beforeEach(() => {
	// jsdom has no modal dialogs; these stand in for the browser's.
	Object.assign(HTMLDialogElement.prototype, {
		showModal(this: HTMLDialogElement) {
			this.open = true;
		},
		close(this: HTMLDialogElement) {
			this.open = false;
		},
	});
	vi.stubGlobal("fetch", answer);
	sidebar.setOpen(true);
});
afterEach(async () => {
	dispose();
	user = null;
	await account.refresh();
	for (const session of sessions.open()) sessions.close(session.id);
	router.navigate("/");
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

const control = (label: string) =>
	[...document.querySelectorAll<HTMLElement>("button, a")].find(
		(candidate) => candidate.textContent?.trim() === label || candidate.ariaLabel === label,
	);

it("keeps the bar to the session, and sign-in and the account to the sidebar", async () => {
	await account.refresh();
	await sessions.show(VIEWER, null);
	dispose = render(() => <AppFrame inWorkspace>{null}</AppFrame>, document.body);
	const bar = document.querySelector<HTMLElement>(".workspace-bar");
	const controls = [...(bar?.querySelectorAll("a, button") ?? [])];
	expect(controls.map((found) => found.textContent)).toEqual(["Assistant"]);
	expect(document.querySelector(".sidebar__sign-in button")?.textContent).toBe("Sign in");
	user = { id: "u", displayName: "Ada Lovelace", plan: "free" };
	await account.refresh();
	expect(document.querySelector(".sidebar__sign-in")).toBeNull();
	expect(document.querySelector(".account-menu__toggle")?.textContent).toBe(
		"ALAccount: Ada LovelaceFree plan",
	);
});

it("says when the app on screen cannot keep its work in a session", async () => {
	const viewer = await sessions.show(VIEWER, null);
	const editor = await sessions.show(EDITOR, null);
	dispose = render(() => <AppFrame inWorkspace>{null}</AppFrame>, document.body);
	const save = () => document.querySelector<HTMLElement>(".workspace-bar__save");
	expect(save()).toBeNull();
	sessions.find(editor)?.save({ page: 1 });
	expect(save()?.textContent).toBe("Not saved");
	expect(save()?.title).toBe("Sign in to save this session to your account");

	await sessions.show(VIEWER, viewer);
	router.navigate(sessionHref({ id: viewer, tool: VIEWER }));
	expect(save()?.textContent).toBe("Not saved");
	expect(save()?.title).toMatch(/^This app does not save its work to sessions yet/);
	expect(
		document.querySelector('.sidebar-row[data-current] [data-status="unsaved"]'),
	).not.toBeNull();
});

it("keeps every open session running and shows only the active one", async () => {
	const first = await sessions.show(VIEWER, null);
	await sessions.show(EDITOR, null);
	dispose = render(() => <AppFrame inWorkspace>{null}</AppFrame>, document.body);
	const stages = [...document.querySelectorAll<HTMLElement>(".workspace__session")];
	expect(stages.map((stage) => stage.textContent)).toEqual(["Viewer app", "Editor app"]);
	expect(stages.map((stage) => stage.hasAttribute("data-shown"))).toEqual([false, true]);
	expect(stages[0]?.inert).toBe(true);
	expect(document.querySelector("h1 .workspace-bar__name")?.textContent).toBe("Editor");

	await sessions.show(VIEWER, first);
	expect(stages.map((stage) => stage.hasAttribute("data-shown"))).toEqual([true, false]);
	expect(document.querySelector("h1 .workspace-bar__name")?.textContent).toBe("Viewer");
});

it("sits the sidebar beside the app, listing the open sessions, and closes it from its head", async () => {
	await sessions.show(VIEWER, null);
	const second = await sessions.show(VIEWER, null);
	router.navigate(sessionHref({ id: second, tool: VIEWER }));
	dispose = render(() => <AppFrame inWorkspace>{null}</AppFrame>, document.body);
	const workspace = document.querySelector(".workspace") as HTMLElement;
	const aside = document.querySelector("aside.sidebar") as HTMLElement;
	expect(workspace.dataset.sidebar).toBe("open");
	expect(aside.getAttribute("aria-label")).toBe("Sidebar");
	const pages = [...aside.querySelectorAll("nav a")].map((link) => link.textContent);
	expect(pages).toEqual(["Home", "Apps", "Files"]);
	expect(aside.querySelector(".badge")?.textContent).toBe("Staging");
	expect(control("Open sidebar")).toBeUndefined();

	const titles = [...aside.querySelectorAll(".sidebar-row__title")].map((row) => row.textContent);
	expect(titles).toEqual(["Viewer", "Viewer 2"]);
	expect(aside.querySelector('[aria-current="page"] .sidebar-row__title')?.textContent).toBe(
		"Viewer 2",
	);
	expect(control("Close Viewer 2")?.title).toBe("Close session");
	expect(aside.textContent).toContain("Sign in to use the assistant");

	control("Close sidebar")?.click();
	expect(workspace.dataset.sidebar).toBe("closed");
	expect(aside.inert).toBe(true);
	control("Open sidebar")?.click();
	expect(workspace.dataset.sidebar).toBe("open");
	expect(localStorage.getItem("openware.sidebar")).toBe("open");
});

it("starts a new session of any browser app from New session", async () => {
	await sessions.show(VIEWER, null);
	dispose = render(() => <AppFrame inWorkspace>{null}</AppFrame>, document.body);
	const panel = document.getElementById("new-session-apps") as HTMLElement;
	expect(panel.hidden).toBe(true);
	control("New session")?.click();
	expect(panel.hidden).toBe(false);
	expect(control("New Editor session")?.getAttribute("href")).toBe("/t/editor");
	expect(control("New Viewer session")?.getAttribute("href")).toBe("/t/viewer");
});

it("is out of sight and out of reach while the site's pages show", async () => {
	await sessions.show(VIEWER, null);
	dispose = render(() => <AppFrame inWorkspace={false}>a page</AppFrame>, document.body);
	const workspace = document.querySelector(".workspace-view") as HTMLElement;
	expect(workspace.hasAttribute("data-hidden")).toBe(true);
	expect(workspace.inert).toBe(true);
	expect(document.getElementById("content")?.textContent).toBe("a page");
});

it("shows the assistant beside the app, from its button and from Ctrl+J", async () => {
	await account.refresh();
	await sessions.show(VIEWER, null);
	dispose = render(() => <AppFrame inWorkspace>{null}</AppFrame>, document.body);
	const panel = () => document.getElementById("assistant-panel");
	expect(panel()).toBeNull();
	control("Assistant")?.click();
	expect(panel()?.getAttribute("aria-label")).toBe("Assistant");
	expect(document.activeElement?.getAttribute("aria-label")).toBe("Message to the assistant");
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "j", ctrlKey: true }));
	expect(panel()).toBeNull();
});
