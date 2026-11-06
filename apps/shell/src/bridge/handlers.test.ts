import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { handoffState } from "../services/handoff.ts";
import { modalState } from "../services/modal.ts";
import { toastState } from "../services/toasts.ts";
import { createHandlers } from "./handlers.ts";

const release = vi.hoisted(() => ({ tools: [] as ShellTool[] }));
vi.mock("../releases.ts", () => ({
	releases: {
		tools: () => release.tools,
		find: (id: string) => release.tools.find((tool) => tool.id === id),
	},
}));

const app = (id: string, name: string, capabilities: string[]) =>
	({ id, name, project: id, capabilities }) as unknown as ShellTool;
const EXAMPLE = app("example", "Example", ["files.open", "files.save"]);
const VIEWER = app("viewer", "Viewer", ["files.open"]);
const CLOCK = app("clock", "Clock", ["files.save"]);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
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
		handoffState.offer("viewer", { ...pdf(), data: pdf().data.buffer, lastModified: 7 });
		const opened = await createHandlers(VIEWER)["files.open"]({ accept: [".pdf"] });
		expect(opened).toHaveLength(1);
		expect(opened[0]).toMatchObject({ name: "report.pdf", type: "application/pdf", size: 2 });
		expect(new Uint8Array(opened[0]?.data ?? new ArrayBuffer(0))).toEqual(new Uint8Array([37, 80]));
		expect(lastToast()).toMatchObject({ source: "Viewer", message: "Opened report.pdf" });
		expect(handoffState.pending()).toBeNull();
	});

	it("run the picker and mark the handoff rejected when the app wants another type", async () => {
		handoffState.offer("viewer", { ...pdf(), data: pdf().data.buffer, lastModified: 7 });
		const opened = await createHandlers(VIEWER)["files.open"]({ accept: ["image/*"] });
		expect(opened).toEqual([]);
		expect(HTMLInputElement.prototype.click).toHaveBeenCalledOnce();
		expect(handoffState.waitingFor("viewer")?.rejected).toBe(true);
	});

	it("leave a handoff for another app alone", async () => {
		handoffState.offer("viewer", { ...pdf(), data: pdf().data.buffer, lastModified: 7 });
		expect(await createHandlers(EXAMPLE)["files.open"]({})).toEqual([]);
		expect(handoffState.waitingFor("viewer")?.rejected).toBe(false);
	});

	it("announce a save and hand the saved file to the app the user picks", async () => {
		const saved = await createHandlers(EXAMPLE)["files.save"](pdf());
		expect(saved).toEqual({ saved: true });
		const toast = lastToast();
		expect(toast).toMatchObject({ source: "Example", message: "Saved report.pdf" });
		expect(toast?.action?.label).toBe("Open in another app");

		toast?.action?.run();
		const request = modalState.current();
		expect(request?.kind).toBe("choose-app");
		if (request?.kind !== "choose-app") return;
		expect(request.file).toBe("report.pdf");
		expect(request.apps.map((target) => target.id)).toEqual(["viewer"]);

		modalState.close("viewer");
		await settle();
		expect(handoffState.waitingFor("viewer")).toMatchObject({
			name: "report.pdf",
			rejected: false,
		});
		expect(location.pathname).toBe("/t/viewer");
	});

	it("offer no handoff after a save when no other app opens files", async () => {
		release.tools = [EXAMPLE, CLOCK];
		await createHandlers(EXAMPLE)["files.save"](pdf());
		expect(lastToast()).toMatchObject({ message: "Saved report.pdf", action: undefined });
	});
});
