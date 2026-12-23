import { describe, expect, it } from "vitest";
import { isOpenwareError } from "../errors.ts";
import { SCRATCH_MAX_FILES } from "../protocol.ts";
import { themeFor } from "../theme.ts";
import { createFakePlatform, fakeFile } from "./platform.ts";
import { createServiceHandlers, createServiceState, TEST_USER } from "./services.ts";

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
	const error = await promise.catch((caught: unknown) => caught);
	return isOpenwareError(error) ? error.code : undefined;
}

describe("createFakePlatform", () => {
	it("returns queued files and records saves", async () => {
		const platform = createFakePlatform();
		platform.queueFiles(fakeFile("a.txt", "hello", "text/plain"), fakeFile("b.txt", "x"));
		const files = await platform.openware.files.open({ multiple: true });
		expect(files.map((file) => file.name)).toEqual(["a.txt", "b.txt"]);
		expect(new TextDecoder().decode(files[0]?.data)).toBe("hello");

		await platform.openware.files.save({ name: "out.txt", data: new TextEncoder().encode("out") });
		expect(platform.saved[0]?.name).toBe("out.txt");
		expect(new TextDecoder().decode(platform.saved[0]?.data)).toBe("out");
	});

	it("tells the tool of a file handed to it, which its next open call returns", async () => {
		const platform = createFakePlatform();
		const heard: string[] = [];
		const stop = platform.openware.files.onOffered((file) =>
			heard.push(`${file.name} ${file.type}`),
		);
		platform.offerFile(fakeFile("song.wav", "riff", "audio/wav"));
		expect(heard).toEqual(["song.wav audio/wav"]);
		platform.queueFiles(fakeFile("picked.wav", "x"));
		const [taken] = await platform.openware.files.open({ accept: [".wav"] });
		expect(taken?.name).toBe("song.wav");
		expect((await platform.openware.files.open()).map((file) => file.name)).toEqual(["picked.wav"]);

		stop();
		platform.offerFile(fakeFile("later.wav", "x"));
		expect(heard).toHaveLength(1);
	});

	it("keeps an offer nobody heard for the first listener, until an open call settles it", async () => {
		const platform = createFakePlatform();
		platform.offerFile(fakeFile("early.wav", "x", "audio/wav"));
		const first: string[] = [];
		const second: string[] = [];
		platform.openware.files.onOffered((file) => first.push(file.name));
		platform.openware.files.onOffered((file) => second.push(file.name));
		expect(first).toEqual([]);
		await Promise.resolve();
		expect([first, second]).toEqual([["early.wav"], []]);

		const settled = createFakePlatform();
		settled.offerFile(fakeFile("notes.txt", "x", "text/plain"));
		expect(await settled.openware.files.open({ accept: [".wav"] })).toEqual([]);
		const late: string[] = [];
		settled.openware.files.onOffered((file) => late.push(file.name));
		await Promise.resolve();
		expect(late).toEqual([]);
	});

	it("hands over several files at once, all to a call that takes several", async () => {
		const platform = createFakePlatform();
		const heard: string[] = [];
		platform.openware.files.onOffered((file) => heard.push(`${file.name} of ${file.count}`));
		const tracks = ["drums.wav", "bass.wav", "notes.txt"].map((name) => fakeFile(name, name));
		platform.offerFiles(...tracks);
		expect(heard).toEqual(["drums.wav of 3"]);
		const taken = await platform.openware.files.open({ accept: [".wav"], multiple: true });
		expect(taken.map((file) => file.name)).toEqual(["drums.wav", "bass.wav"]);
		expect(await platform.openware.files.open({ multiple: true })).toEqual([]);
	});

	it("gives a call that takes one file the first, and tells the tool of the rest", async () => {
		const platform = createFakePlatform();
		const heard: string[] = [];
		platform.openware.files.onOffered((file) => heard.push(`${file.name} of ${file.count}`));
		platform.offerFiles(fakeFile("drums.wav", "a"), fakeFile("bass.wav", "b"));
		expect((await platform.openware.files.open()).map((file) => file.name)).toEqual(["drums.wav"]);
		expect(heard).toEqual(["drums.wav of 2", "bass.wav of 1"]);
		expect((await platform.openware.files.open()).map((file) => file.name)).toEqual(["bass.wav"]);
		expect(heard).toHaveLength(2);
	});

	it("records the files a tool sends to another app, and says which app took them", async () => {
		const platform = createFakePlatform();
		const mix = { name: "mix.wav", type: "audio/wav", data: new TextEncoder().encode("riff") };
		expect(await platform.openware.files.send([mix])).toEqual({ sent: true, app: "Other app" });
		platform.sendTo("Wave editor");
		const stems = [
			{ ...mix, name: "drums.wav" },
			{ name: "bass.wav", data: new Blob(["b"]) },
		];
		expect(await platform.openware.files.send(stems)).toEqual({ sent: true, app: "Wave editor" });
		platform.sendTo(null);
		expect(await platform.openware.files.send([mix])).toEqual({ sent: false, app: null });
		expect(platform.sent.map((sent) => [sent.app, sent.files.map((file) => file.name)])).toEqual([
			["Other app", ["mix.wav"]],
			["Wave editor", ["drums.wav", "bass.wav"]],
			[null, ["mix.wav"]],
		]);
		expect(new TextDecoder().decode(platform.sent[0]?.files[0]?.data)).toBe("riff");
		expect(platform.sent[1]?.files[1]?.type).toBe("application/octet-stream");
		expect(createFakePlatform({ sendsTo: null }).sent).toEqual([]);
	});

	it("records what a tool prints, and prints only PDFs", async () => {
		const platform = createFakePlatform();
		const pdf = new TextEncoder().encode("%PDF-1.7\n");
		await platform.openware.files.print({ name: "report.pdf", data: pdf });
		expect(platform.printed.map((file) => [file.name, file.type])).toEqual([
			["report.pdf", "application/pdf"],
		]);
		const page = new Blob(["<h1>Report</h1>"]);
		expect(await codeOf(platform.openware.files.print({ name: "a.pdf", data: page }))).toBe(
			"INVALID_REQUEST",
		);
		expect(platform.printed).toHaveLength(1);
		const denied = createFakePlatform({ capabilities: ["files.save"] });
		expect(await codeOf(denied.openware.files.print({ name: "a.pdf", data: pdf }))).toBe(
			"CAPABILITY_DENIED",
		);
	});

	it("refuses files.send without files, with too many or with a file that is none", async () => {
		const platform = createFakePlatform();
		const file = { name: "a.wav", data: new Uint8Array(1) };
		const send = (files: unknown) => codeOf(platform.openware.files.send(files as never));
		expect(await send([])).toBe("INVALID_REQUEST");
		expect(await send(Array.from({ length: 51 }, () => file))).toBe("INVALID_REQUEST");
		expect(await send([{ ...file, path: "/etc" }])).toBe("INVALID_REQUEST");
		expect(await send([{ name: "", data: file.data }])).toBe("INVALID_REQUEST");
		expect(await send([{ name: "a.wav", data: "text" }])).toBe("INVALID_REQUEST");
		expect(await send([{ ...file, type: "not a type" }])).toBe("INVALID_REQUEST");
		expect(platform.sent).toEqual([]);
		const denied = createFakePlatform({ capabilities: ["files.save"] });
		expect(await codeOf(denied.openware.files.send([file]))).toBe("CAPABILITY_DENIED");
	});

	it("offers no file to a tool that does not declare files.open", () => {
		const platform = createFakePlatform({ capabilities: ["ui.toast"] });
		const heard: string[] = [];
		platform.openware.files.onOffered((file) => heard.push(file.name));
		platform.offerFile(fakeFile("song.wav", "x"));
		expect(heard).toEqual([]);
	});

	it("treats an empty queue as a cancelled picker", async () => {
		expect(await createFakePlatform().openware.files.open()).toEqual([]);
	});

	it("enforces declared capabilities", async () => {
		const platform = createFakePlatform({ capabilities: ["ui.toast"] });
		expect(await codeOf(platform.openware.files.open())).toBe("CAPABILITY_DENIED");
		expect(() => platform.openware.ui.theme()).toThrow(/ui.theme/);
		expect(platform.openware.has("ui.toast")).toBe(true);
	});

	it("enforces the telemetry allowlist when given", async () => {
		const platform = createFakePlatform({ telemetryEvents: ["opened"] });
		await platform.openware.telemetry.event("opened", { pages: 2 });
		expect(platform.events).toEqual([{ name: "opened", props: { pages: 2 } }]);
		expect(await codeOf(platform.openware.telemetry.event("other"))).toBe("INVALID_REQUEST");
	});

	it("stores scratch data within the quota", async () => {
		const platform = createFakePlatform({ scratchQuota: 8 });
		await platform.openware.scratch.write("a", new Uint8Array(5));
		await platform.openware.scratch.write("a", new Uint8Array(8));
		expect(await platform.openware.scratch.usage()).toEqual({ used: 8, quota: 8 });
		expect(await codeOf(platform.openware.scratch.write("b", new Uint8Array(1)))).toBe(
			"QUOTA_EXCEEDED",
		);
		expect(await platform.openware.scratch.list()).toEqual([{ path: "a", size: 8 }]);
		await platform.openware.scratch.delete("a");
		expect(await platform.openware.scratch.read("a")).toBeNull();
	});

	it("limits the number of scratch files, though files may still be replaced or deleted", async () => {
		const platform = createFakePlatform();
		const empty = new ArrayBuffer(0);
		for (let n = 0; n < SCRATCH_MAX_FILES; n += 1) platform.scratch.set(`f${n}`, empty);
		expect(await codeOf(platform.openware.scratch.write("one-more", new Uint8Array(0)))).toBe(
			"QUOTA_EXCEEDED",
		);
		await platform.openware.scratch.write("f0", new Uint8Array(2));
		expect(await platform.openware.scratch.usage()).toMatchObject({ used: 2 });
		await platform.openware.scratch.delete("f1");
		await platform.openware.scratch.write("one-more", new Uint8Array(0));
		expect(platform.scratch.size).toBe(SCRATCH_MAX_FILES);
	});

	it("copies data across the boundary like postMessage", async () => {
		const platform = createFakePlatform();
		const bytes = new Uint8Array([1, 2, 3]);
		await platform.openware.scratch.write("k", bytes);
		bytes[0] = 9;
		const stored = await platform.openware.scratch.read("k");
		expect(new Uint8Array(stored ?? new ArrayBuffer(0))[0]).toBe(1);
	});

	it("records toasts and answers dialogs", async () => {
		const platform = createFakePlatform({ answerDialog: (request) => request.tone !== "danger" });
		await platform.openware.ui.toast("Saved", "success");
		expect(
			await platform.openware.ui.dialog({ title: "Delete?", message: "m", tone: "danger" }),
		).toBe(false);
		expect(platform.toasts).toEqual([{ message: "Saved", kind: "success" }]);
		expect(platform.dialogs).toHaveLength(1);
	});

	it("serves the user, entitlements, cloud files and render jobs", async () => {
		const platform = createFakePlatform({ entitlements: new Set(["export.hd"]) });
		const { openware } = platform;
		expect((await openware.user.current())?.plan).toBe("free");
		expect(await openware.entitlements.check("export.hd")).toBe(true);
		expect(await openware.entitlements.check("other")).toBe(false);

		const id = await openware.cloud.save({
			name: "doc.pdf",
			data: new Uint8Array(4),
			type: "application/pdf",
		});
		expect(await openware.cloud.list({ accept: [".pdf"] })).toMatchObject([
			{ id, name: "doc.pdf", size: 4 },
		]);
		expect(await openware.cloud.list({ accept: [".png"] })).toEqual([]);
		expect((await openware.cloud.open())?.id).toBe(id);
		expect(await codeOf(openware.cloud.open("missing"))).toBe("NOT_FOUND");

		expect(await openware.render.submit("video", new Uint8Array(1))).toBe("render-1");
		expect(platform.renderJobs).toHaveLength(1);
	});

	it("lists cloud files by type family, most recently changed first", async () => {
		const { openware } = createFakePlatform();
		const save = (name: string, type: string, id?: string) =>
			openware.cloud.save({
				name,
				type,
				data: new Uint8Array(1),
				...(id === undefined ? {} : { id }),
			});
		await save("doc.pdf", "application/pdf");
		const scan = await save("scan.png", "image/png");
		const photo = await save("Photo.JPG", "image/jpeg");

		const names = async (accept?: string[]) =>
			(await openware.cloud.list(accept === undefined ? {} : { accept })).map((file) => file.name);
		expect(await names(["image/*"])).toEqual(["Photo.JPG", "scan.png"]);
		expect(await names([".jpg", "application/*"])).toEqual(["Photo.JPG", "doc.pdf"]);
		expect(await names(["audio/*"])).toEqual([]);
		expect((await openware.cloud.open())?.id).toBe(photo);

		await save("scan.png", "image/png", scan);
		expect(await names()).toEqual(["scan.png", "Photo.JPG", "doc.pdf"]);
		expect((await openware.cloud.open())?.id).toBe(scan);
	});

	it("fails cloud calls while nobody is signed in, like the shell", async () => {
		const platform = createFakePlatform({ user: null });
		const { openware } = platform;
		const note = { name: "note.txt", data: new Uint8Array(1) };
		expect(await openware.user.current()).toBeNull();
		for (const call of [
			openware.cloud.list(),
			openware.cloud.open(),
			openware.cloud.open("cloud-1"),
			openware.cloud.save(note),
		]) {
			const error = await call.catch((caught: unknown) => caught);
			expect(error).toMatchObject({ code: "UNAVAILABLE", message: "Sign in to use cloud storage" });
		}
		expect(platform.cloud.size).toBe(0);

		platform.user = TEST_USER;
		const id = await openware.cloud.save(note);
		expect(await openware.cloud.list()).toMatchObject([{ id, name: "note.txt" }]);
	});

	it("keeps cloud saves within 1 GB an account, counting a replaced file once", async () => {
		const stored = (id: string, size: number) =>
			[
				id,
				{ id, name: id, type: "audio/wav", size, modifiedAt: 0, data: new ArrayBuffer(0) },
			] as const;
		const platform = createFakePlatform({
			cloud: new Map([stored("mix", 1024 ** 3 - 4), stored("take", 2)]),
		});
		const save = (bytes: number, id?: string) =>
			platform.openware.cloud.save({
				name: "new.wav",
				data: new Uint8Array(bytes),
				...(id === undefined ? {} : { id }),
			});

		expect(await codeOf(save(3))).toBe("QUOTA_EXCEEDED");
		expect(platform.cloud.size).toBe(2);
		await save(3, "take");
		await save(1);
		expect(await codeOf(save(1))).toBe("QUOTA_EXCEEDED");
		expect(await codeOf(save(4, "take"))).toBe("QUOTA_EXCEEDED");
		expect(platform.cloud.get("take")?.size).toBe(3);
	});

	it("refuses a cloud file over 100 MB", async () => {
		const state = createServiceState();
		const save = createServiceHandlers(state)["cloud.save"];
		const file = (bytes: number) => ({ name: "long.wav", data: new ArrayBuffer(bytes) });
		const limit = 100 * 1024 * 1024;

		const error = await Promise.resolve(file(limit + 1))
			.then(save)
			.catch((caught: unknown) => caught);
		expect(error).toMatchObject({ code: "QUOTA_EXCEEDED", message: "Files can be at most 100 MB" });
		expect(state.cloud.size).toBe(0);
		await save(file(limit));
		expect(state.cloud.size).toBe(1);
	});

	it("answers session.state with the preset state, then keeps each save with its title", async () => {
		const platform = createFakePlatform({ sessionState: { pages: [1, 2] } });
		const { session } = platform.openware;
		expect(await session.load()).toEqual({ pages: [1, 2] });
		await session.save({ pages: [2, 1] }, { title: "alpha.pdf" });
		await session.save({ pages: [2] });
		expect(platform.sessionSaves).toEqual([
			{ state: { pages: [2, 1] }, title: "alpha.pdf" },
			{ state: { pages: [2] } },
		]);
		expect(await session.load()).toEqual({ pages: [2] });
		expect(await createFakePlatform().openware.session.load()).toBeNull();

		expect(await codeOf(session.save({ pages: [] }, { title: " " }))).toBe("INVALID_REQUEST");
		const denied = createFakePlatform({ capabilities: ["storage.scratch"] });
		expect(await codeOf(denied.openware.session.load())).toBe("CAPABILITY_DENIED");
		expect(platform.sessionSaves).toHaveLength(2);
	});

	it("pushes theme changes", () => {
		const platform = createFakePlatform();
		let mode = "";
		platform.openware.ui.onThemeChange((theme) => {
			mode = theme.mode;
		});
		platform.setTheme(themeFor("dark"));
		expect(mode).toBe("dark");
		expect(platform.openware.ui.theme().mode).toBe("dark");
	});
});
