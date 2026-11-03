import { describe, expect, it } from "vitest";
import { isSuiteError } from "../errors.ts";
import { themeFor } from "../theme.ts";
import { createFakePlatform, fakeFile } from "./platform.ts";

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
