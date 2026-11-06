import { createRoot } from "solid-js";
import { describe, expect, it } from "vitest";
import type { ShellTool } from "../releases.ts";
import { accepts, createHandoffs, handoffTargets, typeFromName } from "./handoff.ts";

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const report = () => ({
	name: "Report.PDF",
	type: "application/pdf",
	data: bytes("%PDF"),
	lastModified: 5,
});

describe("accept lists", () => {
	it("match extensions, types and type families, ignoring case", () => {
		const file = { name: "Report.PDF", type: "application/pdf" };
		expect(accepts(file)).toBe(true);
		expect(accepts(file, [])).toBe(true);
		expect(accepts(file, [".pdf"])).toBe(true);
		expect(accepts(file, ["Application/PDF"])).toBe(true);
		expect(accepts(file, ["application/*"])).toBe(true);
		expect(accepts(file, [".txt", "image/*"])).toBe(false);
		expect(accepts({ name: "photo.png", type: "image/png" }, ["image/*"])).toBe(true);
	});

	it("guess the type of stored files from their names", () => {
		expect(typeFromName("notes/a.TXT")).toBe("text/plain");
		expect(typeFromName("scan.pdf")).toBe("application/pdf");
		expect(typeFromName("README")).toBe("application/octet-stream");
	});
});

describe("handoff targets", () => {
	const tool = (id: string, capabilities: string[]) =>
		({ id, name: id, capabilities }) as unknown as ShellTool;

	it("are the apps that open files, without the file's source", () => {
		const tools = [
			tool("viewer", ["files.open"]),
			tool("editor", ["files.open", "files.save"]),
			tool("clock", ["ui.toast"]),
		];
		expect(handoffTargets(tools).map((target) => target.id)).toEqual(["viewer", "editor"]);
		expect(handoffTargets(tools, "editor").map((target) => target.id)).toEqual(["viewer"]);
	});
});

describe("pending handoffs", () => {
	const create = () => createRoot(() => createHandoffs());

	it("wait for their target and go to it once, when it accepts the type", () => {
		const handoffs = create();
		handoffs.offer("viewer", report());
		expect(handoffs.waitingFor("editor")).toBeNull();
		expect(handoffs.take("editor", [])).toBeNull();
		expect(handoffs.waitingFor("viewer")?.name).toBe("Report.PDF");

		const opened = handoffs.take("viewer", [".pdf"]);
		expect(opened).toMatchObject({ name: "Report.PDF", type: "application/pdf", size: 4 });
		expect(opened?.lastModified).toBe(5);
		expect(handoffs.pending()).toBeNull();
		expect(handoffs.take("viewer")).toBeNull();
	});

	it("keep waiting, marked as rejected, when the target asks for another type", () => {
		const handoffs = create();
		handoffs.offer("viewer", report());
		expect(handoffs.take("viewer", ["image/*"])).toBeNull();
		expect(handoffs.waitingFor("viewer")?.rejected).toBe(true);
		expect(handoffs.take("viewer", ["application/pdf"])?.name).toBe("Report.PDF");
	});

	it("hold their own copy of the bytes, and can be discarded or replaced", () => {
		const handoffs = create();
		const file = report();
		handoffs.offer("viewer", file);
		new Uint8Array(file.data).fill(0);
		expect(new TextDecoder().decode(handoffs.pending()?.data)).toBe("%PDF");

		handoffs.offer("editor", { ...report(), name: "b.pdf" });
		expect(handoffs.waitingFor("viewer")).toBeNull();
		expect(handoffs.waitingFor("editor")?.name).toBe("b.pdf");
		handoffs.discard();
		expect(handoffs.pending()).toBeNull();
	});
});
