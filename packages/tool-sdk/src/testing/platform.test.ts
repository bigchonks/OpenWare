import { describe, expect, it } from "vitest";
import { isSuiteError } from "../errors.ts";
import { SCRATCH_MAX_FILES } from "../protocol.ts";
import { themeFor } from "../theme.ts";
import { createFakePlatform, fakeFile } from "./platform.ts";
import { createServiceHandlers, createServiceState, TEST_USER } from "./services.ts";

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
	const error = await promise.catch((caught: unknown) => caught);
	return isSuiteError(error) ? error.code : undefined;
}

describe("createFakePlatform", () => {
	it("returns queued files and records saves", async () => {
		const platform = createFakePlatform();
		platform.queueFiles(fakeFile("a.txt", "hello", "text/plain"), fakeFile("b.txt", "x"));
		const files = await platform.suite.files.open({ multiple: true });
		expect(files.map((file) => file.name)).toEqual(["a.txt", "b.txt"]);
		expect(new TextDecoder().decode(files[0]?.data)).toBe("hello");

		await platform.suite.files.save({ name: "out.txt", data: new TextEncoder().encode("out") });
		expect(platform.saved[0]?.name).toBe("out.txt");
		expect(new TextDecoder().decode(platform.saved[0]?.data)).toBe("out");
	});

	it("treats an empty queue as a cancelled picker", async () => {
		expect(await createFakePlatform().suite.files.open()).toEqual([]);
	});

	it("enforces declared capabilities", async () => {
		const platform = createFakePlatform({ capabilities: ["ui.toast"] });
		expect(await codeOf(platform.suite.files.open())).toBe("CAPABILITY_DENIED");
		expect(() => platform.suite.ui.theme()).toThrow(/ui.theme/);
		expect(platform.suite.has("ui.toast")).toBe(true);
	});

	it("enforces the telemetry allowlist when given", async () => {
		const platform = createFakePlatform({ telemetryEvents: ["opened"] });
		await platform.suite.telemetry.event("opened", { pages: 2 });
		expect(platform.events).toEqual([{ name: "opened", props: { pages: 2 } }]);
		expect(await codeOf(platform.suite.telemetry.event("other"))).toBe("INVALID_REQUEST");
	});

	it("stores scratch data within the quota", async () => {
		const platform = createFakePlatform({ scratchQuota: 8 });
		await platform.suite.scratch.write("a", new Uint8Array(5));
		await platform.suite.scratch.write("a", new Uint8Array(8));
		expect(await platform.suite.scratch.usage()).toEqual({ used: 8, quota: 8 });
		expect(await codeOf(platform.suite.scratch.write("b", new Uint8Array(1)))).toBe(
			"QUOTA_EXCEEDED",
		);
		expect(await platform.suite.scratch.list()).toEqual([{ path: "a", size: 8 }]);
		await platform.suite.scratch.delete("a");
		expect(await platform.suite.scratch.read("a")).toBeNull();
	});

	it("limits the number of scratch files, though files may still be replaced or deleted", async () => {
		const platform = createFakePlatform();
		const empty = new ArrayBuffer(0);
		for (let n = 0; n < SCRATCH_MAX_FILES; n += 1) platform.scratch.set(`f${n}`, empty);
		expect(await codeOf(platform.suite.scratch.write("one-more", new Uint8Array(0)))).toBe(
			"QUOTA_EXCEEDED",
		);
		await platform.suite.scratch.write("f0", new Uint8Array(2));
		expect(await platform.suite.scratch.usage()).toMatchObject({ used: 2 });
		await platform.suite.scratch.delete("f1");
		await platform.suite.scratch.write("one-more", new Uint8Array(0));
		expect(platform.scratch.size).toBe(SCRATCH_MAX_FILES);
	});

	it("copies data across the boundary like postMessage", async () => {
		const platform = createFakePlatform();
		const bytes = new Uint8Array([1, 2, 3]);
		await platform.suite.scratch.write("k", bytes);
		bytes[0] = 9;
		const stored = await platform.suite.scratch.read("k");
		expect(new Uint8Array(stored ?? new ArrayBuffer(0))[0]).toBe(1);
	});

	it("records toasts and answers dialogs", async () => {
		const platform = createFakePlatform({ answerDialog: (request) => request.tone !== "danger" });
		await platform.suite.ui.toast("Saved", "success");
		expect(await platform.suite.ui.dialog({ title: "Delete?", message: "m", tone: "danger" })).toBe(
			false,
		);
		expect(platform.toasts).toEqual([{ message: "Saved", kind: "success" }]);
		expect(platform.dialogs).toHaveLength(1);
	});

	it("serves the user, entitlements, cloud files and render jobs", async () => {
		const platform = createFakePlatform({ entitlements: new Set(["export.hd"]) });
		const { suite } = platform;
		expect((await suite.user.current())?.plan).toBe("free");
		expect(await suite.entitlements.check("export.hd")).toBe(true);
		expect(await suite.entitlements.check("other")).toBe(false);

		const id = await suite.cloud.save({
			name: "doc.pdf",
			data: new Uint8Array(4),
			type: "application/pdf",
		});
		expect(await suite.cloud.list({ accept: [".pdf"] })).toMatchObject([
			{ id, name: "doc.pdf", size: 4 },
		]);
		expect(await suite.cloud.list({ accept: [".png"] })).toEqual([]);
		expect((await suite.cloud.open())?.id).toBe(id);
		expect(await codeOf(suite.cloud.open("missing"))).toBe("NOT_FOUND");

		expect(await suite.render.submit("video", new Uint8Array(1))).toBe("render-1");
		expect(platform.renderJobs).toHaveLength(1);
	});

	it("lists cloud files by type family, most recently changed first", async () => {
		const { suite } = createFakePlatform();
		const save = (name: string, type: string, id?: string) =>
			suite.cloud.save({
				name,
				type,
				data: new Uint8Array(1),
				...(id === undefined ? {} : { id }),
			});
		await save("doc.pdf", "application/pdf");
		const scan = await save("scan.png", "image/png");
		const photo = await save("Photo.JPG", "image/jpeg");

		const names = async (accept?: string[]) =>
			(await suite.cloud.list(accept === undefined ? {} : { accept })).map((file) => file.name);
		expect(await names(["image/*"])).toEqual(["Photo.JPG", "scan.png"]);
		expect(await names([".jpg", "application/*"])).toEqual(["Photo.JPG", "doc.pdf"]);
		expect(await names(["audio/*"])).toEqual([]);
		expect((await suite.cloud.open())?.id).toBe(photo);

		await save("scan.png", "image/png", scan);
		expect(await names()).toEqual(["scan.png", "Photo.JPG", "doc.pdf"]);
		expect((await suite.cloud.open())?.id).toBe(scan);
	});

	it("fails cloud calls while nobody is signed in, like the shell", async () => {
		const platform = createFakePlatform({ user: null });
		const { suite } = platform;
		const note = { name: "note.txt", data: new Uint8Array(1) };
		expect(await suite.user.current()).toBeNull();
		for (const call of [
			suite.cloud.list(),
			suite.cloud.open(),
			suite.cloud.open("cloud-1"),
			suite.cloud.save(note),
		]) {
			const error = await call.catch((caught: unknown) => caught);
			expect(error).toMatchObject({ code: "UNAVAILABLE", message: "Sign in to use cloud storage" });
		}
		expect(platform.cloud.size).toBe(0);

		platform.user = TEST_USER;
		const id = await suite.cloud.save(note);
		expect(await suite.cloud.list()).toMatchObject([{ id, name: "note.txt" }]);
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
			platform.suite.cloud.save({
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

	it("pushes theme changes", () => {
		const platform = createFakePlatform();
		let mode = "";
		platform.suite.ui.onThemeChange((theme) => {
			mode = theme.mode;
		});
		platform.setTheme(themeFor("dark"));
		expect(mode).toBe("dark");
		expect(platform.suite.ui.theme().mode).toBe("dark");
	});
});
