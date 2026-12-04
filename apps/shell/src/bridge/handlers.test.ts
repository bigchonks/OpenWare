import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { account } from "../services/account.ts";
import { handoffState } from "../services/handoff.ts";
import { modalState } from "../services/modal.ts";
import { toastState } from "../services/toasts.ts";
import { createHandlers } from "./handlers.ts";

// The SDK's test double keeps every render job, input included, so the shell must not answer from it.
vi.mock("@openware/tool-sdk/testing", () => {
	throw new Error("The shell loaded the SDK test double");
});

const release = vi.hoisted(() => ({ tools: [] as ShellTool[] }));
vi.mock("../releases.ts", () => ({
	releases: {
		tools: () => release.tools,
		find: (id: string) => release.tools.find((tool) => tool.id === id),
	},
}));

const app = (id: string, name: string, capabilities: string[]) =>
	({ id, name, project: id, capabilities, opens: [] }) as unknown as ShellTool;
const EXAMPLE = app("example", "Example", ["files.open", "files.save"]);
const VIEWER = app("viewer", "Viewer", ["files.open"]);
const CLOCK = app("clock", "Clock", ["files.save"]);

const lastToast = () => toastState.toasts().at(-1);
const pdf = () => ({ name: "report.pdf", type: "application/pdf", data: new Uint8Array([37, 80]) });

describe("file handlers", () => {
	beforeEach(() => {
		release.tools = [EXAMPLE, VIEWER, CLOCK];
		URL.createObjectURL = vi.fn(() => "blob:file");
		URL.revokeObjectURL = vi.fn();
		window.scrollTo = vi.fn();
		vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
		// The browser picker never opens in tests; it reports a cancel instead.
		vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
			this: HTMLInputElement,
		) {
			this.dispatchEvent(new Event("cancel"));
		});
	});

	afterEach(() => {
		handoffState.discard();
		vi.restoreAllMocks();
	});

	it("open a handed-off file without the picker when the app accepts its type", async () => {
		handoffState.offer("viewer", [{ ...pdf(), data: pdf().data.buffer, lastModified: 7 }]);
		const opened = await createHandlers(VIEWER)["files.open"]({ accept: [".pdf"] });
		expect(opened).toHaveLength(1);
		expect(opened[0]).toMatchObject({ name: "report.pdf", type: "application/pdf", size: 2 });
		expect(new Uint8Array(opened[0]?.data ?? new ArrayBuffer(0))).toEqual(new Uint8Array([37, 80]));
		expect(lastToast()).toMatchObject({
			source: { from: "app", name: "Viewer", project: "viewer" },
			message: "Opened report.pdf",
		});
		expect(handoffState.pending()).toBeNull();
	});

	it("run the picker and mark the handoff rejected when the app wants another type", async () => {
		handoffState.offer("viewer", [{ ...pdf(), data: pdf().data.buffer, lastModified: 7 }]);
		const opened = await createHandlers(VIEWER)["files.open"]({ accept: ["image/*"] });
		expect(opened).toEqual([]);
		expect(HTMLInputElement.prototype.click).toHaveBeenCalledOnce();
		expect(handoffState.waitingFor("viewer")?.rejected).toBe(true);
	});

	it("leave a handoff for another app alone", async () => {
		handoffState.offer("viewer", [{ ...pdf(), data: pdf().data.buffer, lastModified: 7 }]);
		expect(await createHandlers(EXAMPLE)["files.open"]({})).toEqual([]);
		expect(handoffState.waitingFor("viewer")?.rejected).toBe(false);
	});

	it("announce a save and hand the saved file to the app the user picks", async () => {
		const saved = await createHandlers(EXAMPLE)["files.save"](pdf());
		expect(saved).toEqual({ saved: true });
		const toast = lastToast();
		expect(toast).toMatchObject({
			source: { from: "app", name: "Example" },
			message: "Saved report.pdf",
		});
		expect(toast?.action?.label).toBe("Open in another app");

		toast?.action?.run();
		const request = modalState.current();
		expect(request?.kind).toBe("choose-app");
		if (request?.kind !== "choose-app") return;
		expect(request.file).toBe("report.pdf");
		expect(request.apps.map((target) => target.id)).toEqual(["viewer"]);

		modalState.close("viewer");
		await vi.waitFor(() => expect(location.pathname).toBe("/t/viewer"));
		const handed = handoffState.waitingFor("viewer");
		expect(handed?.rejected).toBe(false);
		expect(handed?.files).toHaveLength(1);
		expect(handed?.files[0]).toMatchObject({ name: "report.pdf", type: "application/pdf" });
		expect(new Uint8Array(handed?.files[0]?.data ?? new ArrayBuffer(0))).toEqual(
			new Uint8Array([37, 80]),
		);
	});

	it("download a saved Blob as it is, reading its bytes only for a handoff", async () => {
		const blob = new Blob(["%PDF"], { type: "application/pdf" });
		const read = vi.spyOn(Blob.prototype, "arrayBuffer");
		await createHandlers(EXAMPLE)["files.save"]({ name: "report.pdf", data: blob });
		expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
		const downloaded = vi.mocked(URL.createObjectURL).mock.calls[0]?.[0] as Blob;
		expect(downloaded).toMatchObject({ size: 4, type: "application/pdf" });
		expect(read).not.toHaveBeenCalled();

		lastToast()?.action?.run();
		modalState.close("viewer");
		await vi.waitFor(() =>
			expect(handoffState.waitingFor("viewer")?.files[0]?.name).toBe("report.pdf"),
		);
		expect(read).toHaveBeenCalledOnce();
	});

	it("offer no handoff after a save when no other app opens files", async () => {
		release.tools = [EXAMPLE, CLOCK];
		await createHandlers(EXAMPLE)["files.save"](pdf());
		expect(lastToast()).toMatchObject({ message: "Saved report.pdf", action: undefined });
	});
});

describe("dialog handlers", () => {
	afterEach(() => {
		while (modalState.current() !== undefined) modalState.cancel();
	});

	it("ask in the app's name, and the answer goes back to the app", async () => {
		const asked = createHandlers(EXAMPLE)["ui.dialog"]({ title: "Clear?", message: "Sure?" });
		expect(modalState.current()).toMatchObject({
			kind: "confirm",
			source: { from: "app", name: "Example", project: "example" },
		});
		modalState.close(true);
		expect(await asked).toEqual({ confirmed: true });
	});

	it("are cancelled when the app's session ends, and so is one it asks for later", async () => {
		const session = {};
		const handlers = createHandlers(EXAMPLE, session);
		const first = handlers["ui.dialog"]({ title: "First", message: "Sure?" });
		const second = handlers["ui.dialog"]({ title: "Second", message: "Sure?" });
		const other = createHandlers(VIEWER)["ui.dialog"]({ title: "Viewer", message: "Sure?" });

		modalState.cancelFor(session);
		expect(await Promise.all([first, second])).toEqual([
			{ confirmed: false },
			{ confirmed: false },
		]);
		expect(modalState.current()).toMatchObject({ request: { title: "Viewer" } });
		expect(await handlers["ui.dialog"]({ title: "Late", message: "Sure?" })).toEqual({
			confirmed: false,
		});
		modalState.close(true);
		expect(await other).toEqual({ confirmed: true });
	});
});

describe("service handlers that wait for Phase 8", () => {
	it("say that no plan includes a feature", async () => {
		expect(await createHandlers(EXAMPLE)["entitlements.check"]({ feature: "render.4k" })).toEqual({
			allowed: false,
		});
	});

	it("give each render job its own id, across apps", async () => {
		const job = { kind: "preview", input: new Uint8Array(3) };
		const first = await createHandlers(EXAMPLE)["render.submit"](job);
		const second = await createHandlers(VIEWER)["render.submit"](job);
		expect(first.jobId).toMatch(/^render-\d+$/);
		expect(second.jobId).toMatch(/^render-\d+$/);
		expect(second.jobId).not.toBe(first.jobId);
	});
});

describe("cloud handlers", () => {
	const ADA = { id: "u", displayName: "Ada", plan: "free" };
	const note = () => ({ name: "note.txt", type: "text/plain", data: new Uint8Array([1]) });
	let signedIn = false;
	let asked: string[] = [];

	/** The accounts service: who is signed in, and files only for somebody who is. */
	async function accounts(url: string, init: RequestInit = {}): Promise<Response> {
		asked.push(`${init.method ?? "GET"} ${url}`);
		if (url === "/api/me") return Response.json({ user: signedIn ? ADA : null });
		if (!signedIn)
			return Response.json(
				{ error: { code: "SIGNED_OUT", message: "Signed out" } },
				{ status: 401 },
			);
		if (init.method === "POST") return Response.json({ id: "f1" }, { status: 201 });
		return Response.json([]);
	}

	beforeEach(async () => {
		signedIn = false;
		asked = [];
		vi.stubGlobal("fetch", vi.fn(accounts));
		await account.refresh();
	});
	afterEach(() => {
		while (modalState.current() !== undefined) modalState.cancel();
		vi.unstubAllGlobals();
	});

	it("offer sign-in before a save by somebody signed out, and save once they are in", async () => {
		const saving = createHandlers(EXAMPLE)["cloud.save"](note());
		await vi.waitFor(() => expect(modalState.current()?.kind).toBe("sign-in"));
		expect(asked).not.toContain("POST /api/files");
		signedIn = true;
		await account.refresh();
		modalState.close(true);
		expect(await saving).toEqual({ id: "f1" });
	});

	it("say that the cloud needs a sign-in when the offer is turned down", async () => {
		const opening = createHandlers(EXAMPLE)["cloud.open"]({});
		await vi.waitFor(() => expect(modalState.current()?.kind).toBe("sign-in"));
		modalState.cancel();
		await expect(opening).rejects.toMatchObject({
			code: "UNAVAILABLE",
			message: "Sign in to use cloud storage",
		});
	});

	it("ask nobody who is signed in, and nobody for a file an app names itself", async () => {
		const named = createHandlers(EXAMPLE)["cloud.open"]({ id: "f1" });
		await expect(named).rejects.toMatchObject({ message: "Sign in to use cloud storage" });
		expect(modalState.current()).toBeUndefined();
		const listed = createHandlers(EXAMPLE)["cloud.list"]({});
		await expect(listed).rejects.toMatchObject({ message: "Sign in to use cloud storage" });
		expect(modalState.current()).toBeUndefined();

		signedIn = true;
		await account.refresh();
		expect(await createHandlers(EXAMPLE)["cloud.save"](note())).toEqual({ id: "f1" });
		expect(modalState.current()).toBeUndefined();
	});
});
