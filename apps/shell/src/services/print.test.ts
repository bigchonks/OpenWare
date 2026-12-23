import { afterEach, beforeEach, expect, it, vi } from "vitest";

const pages = vi.hoisted(() => ({ show: vi.fn(), clear: vi.fn() }));
vi.mock("./print-pages.ts", () => ({ showPages: pages.show }));

const PDF = new TextEncoder().encode("%PDF-1.7\n");
const request = { name: "report.pdf", data: PDF };
const frames = () => [...document.querySelectorAll<HTMLIFrameElement>("iframe.print-frame")];

/** What the viewer's frame answers when the page asks it to print. */
let viewerPrint: () => void;

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetModules();
	viewerPrint = vi.fn();
	pages.show.mockReset().mockResolvedValue(pages.clear);
	pages.clear.mockReset();
	document.title = "Press";
	document.body.replaceChildren();
	window.print = vi.fn();
	URL.createObjectURL = vi.fn(() => "about:blank");
	URL.revokeObjectURL = vi.fn();
	vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockImplementation(
		() =>
			({
				get print() {
					return viewerPrint;
				},
			}) as unknown as Window,
	);
	viewer(true);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const viewer = (enabled: boolean) =>
	Object.defineProperty(navigator, "pdfViewerEnabled", { value: enabled, configurable: true });

it("prints in the browser's PDF viewer, under the document's name", async () => {
	const { printFor } = await import("./print.ts");
	viewerPrint = vi.fn(() => expect(document.title).toBe("report"));
	await printFor(request, {});
	expect(viewerPrint).toHaveBeenCalledOnce();
	expect(frames()).toHaveLength(1);
	expect(vi.mocked(URL.createObjectURL).mock.calls[0]?.[0]).toMatchObject({
		type: "application/pdf",
	});
	expect(pages.show).not.toHaveBeenCalled();
	vi.runAllTimers();
	expect(document.title).toBe("Press");
});

it("leaves a title the page took on meanwhile", async () => {
	const { printFor } = await import("./print.ts");
	await printFor(request, {});
	document.title = "Files";
	vi.runAllTimers();
	expect(document.title).toBe("Files");
});

it.each([
	["there is no viewer", () => viewer(false)],
	[
		"the page is a desktop window's",
		() => vi.stubGlobal("openwareWindow", { app: "press", version: "1.0.0", token: "t" }),
	],
])("prints pictures of the pages when %s", async (_, given) => {
	given();
	const { printFor } = await import("./print.ts");
	await printFor(request, {});
	expect(pages.show).toHaveBeenCalledOnce();
	expect(window.print).toHaveBeenCalledOnce();
	expect(frames()).toEqual([]);
});

it("takes the pictures away once the dialog has closed", async () => {
	viewer(false);
	const { printFor } = await import("./print.ts");
	const clear = vi.fn();
	pages.show.mockResolvedValue(clear);
	await printFor(request, {});
	expect(clear).not.toHaveBeenCalled();
	window.dispatchEvent(new Event("afterprint"));
	vi.runAllTimers();
	expect(clear).toHaveBeenCalledOnce();
});

it("prints pictures when the browser keeps the page out of its viewer", async () => {
	Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
		configurable: true,
		get: () => ({
			get print() {
				throw new DOMException("Blocked a frame", "SecurityError");
			},
		}),
	});
	const { printFor } = await import("./print.ts");
	await printFor(request, {});
	expect(window.print).toHaveBeenCalledOnce();
	expect(frames()).toEqual([]);
	expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
});

it("takes away the last document with the next one, and when its app's session ends", async () => {
	const { printFor, endPrinting } = await import("./print.ts");
	const press = {};
	await printFor(request, press);
	await printFor(request, press);
	expect(frames()).toHaveLength(1);
	endPrinting({});
	expect(frames()).toHaveLength(1);
	endPrinting(press);
	expect(frames()).toEqual([]);
	expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it("prints one document at a time, and goes on after one that failed", async () => {
	viewer(false);
	const { printFor } = await import("./print.ts");
	pages.show.mockRejectedValueOnce(new Error("no"));
	const failing = printFor(request, {});
	await expect(printFor(request, {})).rejects.toMatchObject({ code: "UNAVAILABLE" });
	await expect(failing).rejects.toThrow("no");
	await printFor(request, {});
	expect(window.print).toHaveBeenCalledOnce();
});

it("refuses anything but a PDF, so an app cannot show the shell a page of its own", async () => {
	const { printFor } = await import("./print.ts");
	const page = new TextEncoder().encode("<!doctype html><script>alert(1)</script>");
	await expect(printFor({ name: "a.pdf", data: page }, {})).rejects.toMatchObject({
		code: "INVALID_REQUEST",
		message: "data must be a PDF",
	});
	expect(frames()).toEqual([]);
	expect(pages.show).not.toHaveBeenCalled();
});
