import { createRoot } from "solid-js";
import { describe, expect, it } from "vitest";
import type { ShellTool } from "../releases.ts";
import {
	bannerText,
	createHandoffs,
	extensionOf,
	filesLabel,
	handoffTargets,
	typeFromName,
	waitingLabel,
} from "./handoff.ts";

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const report = () => ({
	name: "Report.PDF",
	type: "application/pdf",
	data: bytes("%PDF"),
	lastModified: 5,
});

describe("stored files", () => {
	it("get the type a browser would give them, guessed from their names", () => {
		expect(typeFromName("notes/a.TXT")).toBe("text/plain");
		expect(typeFromName("scan.pdf")).toBe("application/pdf");
		expect(typeFromName("README")).toBe("application/octet-stream");
		expect(typeFromName("Mix.WAV")).toBe("audio/wav");
		expect(typeFromName("take.flac")).toBe("audio/flac");
		expect(typeFromName("song.mp3")).toBe("audio/mpeg");
		expect(typeFromName("tune.mid")).toBe("audio/midi");
	});

	it("have the extension of their last name part, in lower case with its dot", () => {
		expect(extensionOf("Mix.Final.WAV")).toBe(".wav");
		expect(extensionOf("a.b/README")).toBe("");
		expect(extensionOf(".hidden")).toBe("");
		expect(extensionOf("plain")).toBe("");
	});

	it("get a type that is text even when the extension names an object property", () => {
		expect(typeFromName("report.constructor")).toBe("application/octet-stream");
		expect(typeFromName("report.__proto__")).toBe("application/octet-stream");
		expect(typeFromName("report.toString")).toBe("application/octet-stream");
	});
});

describe("handoff targets", () => {
	const tool = (id: string, capabilities: string[], opens: string[] = []) =>
		({ id, name: id, capabilities, opens }) as unknown as ShellTool;
	const ids = (tools: ShellTool[], source: string | undefined, file: string) =>
		handoffTargets(tools, source, file).map((target) => target.id);

	it("are the apps that open files, without the file's source", () => {
		const tools = [
			tool("viewer", ["files.open"]),
			tool("editor", ["files.open", "files.save"]),
			tool("clock", ["ui.toast"]),
		];
		expect(ids(tools, undefined, "notes.txt")).toEqual(["viewer", "editor"]);
		expect(ids(tools, "editor", "notes.txt")).toEqual(["viewer"]);
	});

	it("leave out an app that names the files it opens and not this kind", () => {
		const tools = [
			tool("audio", ["files.open"], [".wav", ".mp3"]),
			tool("pdf", ["files.open"], [".pdf"]),
			tool("any", ["files.open"]),
			tool("player", ["ui.toast"], [".wav"]),
		];
		expect(ids(tools, undefined, "Song.WAV")).toEqual(["audio", "any"]);
		expect(ids(tools, undefined, "folder.wav/scan.pdf")).toEqual(["pdf", "any"]);
		expect(ids(tools, undefined, "README")).toEqual(["any"]);
		expect(ids(tools, "any", "notes.txt")).toEqual([]);
	});
});

describe("pending handoffs", () => {
	const create = () => createRoot(() => createHandoffs());
	const named = (name: string, type = "audio/wav") => ({ ...report(), name, type });
	const names = (files: { name: string }[] | undefined) => (files ?? []).map((file) => file.name);

	it("wait for their target and go to it once, when it accepts the type", () => {
		const handoffs = create();
		handoffs.offer("viewer", [report()]);
		expect(handoffs.waitingFor("editor")).toBeNull();
		expect(handoffs.take("editor", [])).toEqual([]);
		expect(names(handoffs.waitingFor("viewer")?.files)).toEqual(["Report.PDF"]);

		const [opened] = handoffs.take("viewer", [".pdf"]);
		expect(opened).toMatchObject({ name: "Report.PDF", type: "application/pdf", size: 4 });
		expect(opened?.lastModified).toBe(5);
		expect(handoffs.pending()).toBeNull();
		expect(handoffs.take("viewer")).toEqual([]);
	});

	it("keep waiting, marked as rejected, when the target asks for another type", () => {
		const handoffs = create();
		handoffs.offer("viewer", [report()]);
		expect(handoffs.take("viewer", ["image/*"])).toEqual([]);
		expect(handoffs.waitingFor("viewer")?.rejected).toBe(true);
		expect(names(handoffs.take("viewer", ["application/pdf"]))).toEqual(["Report.PDF"]);
	});

	it("hold their own copy of the bytes, and can be discarded or replaced", () => {
		const handoffs = create();
		const file = report();
		handoffs.offer("viewer", [file]);
		new Uint8Array(file.data).fill(0);
		expect(new TextDecoder().decode(handoffs.pending()?.files[0]?.data)).toBe("%PDF");

		handoffs.offer("editor", [{ ...report(), name: "b.pdf" }]);
		expect(handoffs.waitingFor("viewer")).toBeNull();
		expect(names(handoffs.waitingFor("editor")?.files)).toEqual(["b.pdf"]);
		handoffs.offer("viewer", []);
		expect(handoffs.waitingFor("editor")).not.toBeNull();
		handoffs.discard();
		expect(handoffs.pending()).toBeNull();
	});

	it("of several files go all at once to a call that takes several", () => {
		const handoffs = create();
		handoffs.offer("editor", [named("drums.wav"), named("bass.wav"), named("keys.wav")]);
		expect(names(handoffs.take("editor", [".wav"], true))).toEqual([
			"drums.wav",
			"bass.wav",
			"keys.wav",
		]);
		expect(handoffs.pending()).toBeNull();
	});

	it("of several files give a call that takes one the first, and the rest keep waiting", () => {
		const handoffs = create();
		handoffs.offer("editor", [named("drums.wav"), named("bass.wav")]);
		const first = handoffs.pending();
		expect(names(handoffs.take("editor", [".wav"]))).toEqual(["drums.wav"]);
		const rest = handoffs.waitingFor("editor");
		expect(rest).not.toBe(first);
		expect([names(rest?.files), rest?.rejected]).toEqual([["bass.wav"], false]);
		expect(names(handoffs.take("editor"))).toEqual(["bass.wav"]);
		expect(handoffs.pending()).toBeNull();
	});

	it("keep the files the app does not take, marked as rejected once nothing else is left", () => {
		const handoffs = create();
		const notes = named("notes.txt", "text/plain");
		handoffs.offer("editor", [named("drums.wav"), notes, named("bass.wav")]);
		expect(names(handoffs.take("editor", [".wav"], true))).toEqual(["drums.wav", "bass.wav"]);
		const left = handoffs.waitingFor("editor");
		expect([names(left?.files), left?.rejected]).toEqual([["notes.txt"], true]);

		handoffs.offer("editor", [notes, named("drums.wav")]);
		expect(names(handoffs.take("editor", ["audio/*"]))).toEqual(["drums.wav"]);
		expect(handoffs.waitingFor("editor")?.rejected).toBe(true);
	});
});

describe("how files are named", () => {
	it("in a notice: one by its name, several by their number", () => {
		expect(filesLabel([{ name: "mix.wav" }])).toBe("mix.wav");
		expect(filesLabel([{ name: "a.wav" }, { name: "b.wav" }, { name: "c.wav" }])).toBe("3 files");
	});

	it("in the banner's sentence, for files that wait and for files the app refused", () => {
		const one = { target: "editor", files: [report()], rejected: false };
		expect(bannerText("Editor", one)).toBe(
			"Report.PDF is ready to open in Editor. Use the app's open button.",
		);
		expect(bannerText("Editor", { ...one, rejected: true })).toBe(
			"Editor does not open this type of file, so Report.PDF was not handed over.",
		);
		const three = { ...one, files: [report(), report(), report()] };
		expect(bannerText("Editor", three)).toBe(
			"Report.PDF and 2 more are ready to open in Editor. Use the app's open button.",
		);
		expect(bannerText("Editor", { ...three, rejected: true })).toBe(
			"Editor does not open these types of file, so Report.PDF and 2 more were not handed over.",
		);
	});

	it("in the banner: the first, and how many more wait", () => {
		expect(waitingLabel([{ name: "mix.wav" }])).toBe("mix.wav");
		expect(waitingLabel([{ name: "a.wav" }, { name: "b.wav" }, { name: "c.wav" }])).toBe(
			"a.wav and 2 more",
		);
		expect(waitingLabel([])).toBe("");
	});
});
