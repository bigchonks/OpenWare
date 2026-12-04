import type { ShellManifest } from "@openware/platform/manifest";
import { OPENWARE_APP_ID } from "@openware/platform/release";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BUILD = "a".repeat(32);

function manifest(names: string[]): ShellManifest {
	return {
		environment: "staging",
		tools_origin: "https://{tool}.tools.example",
		release: {
			id: "20261106T000000Z-00000000",
			environment: "staging",
			created_at: "2026-11-06T00:00:00Z",
			commit: "b".repeat(40),
			origin: "build",
			from: null,
			tools: names.map((name) => ({
				id: name.toLowerCase(),
				name,
				description: "",
				project: "demo",
				capabilities: [],
				telemetry_events: [],
				build: BUILD,
				commit: "c".repeat(40),
			})),
		},
	};
}

const answer = (body: ShellManifest) => Response.json(body);

/** A fresh copy of the module, since its state lives for the whole page. */
async function freshReleases() {
	vi.resetModules();
	return (await import("./releases.ts")).releases;
}

describe("releases", () => {
	const fetchMock = vi.fn<typeof fetch>();
	beforeEach(() => {
		vi.useFakeTimers();
		fetchMock.mockReset();
		vi.stubGlobal("fetch", fetchMock);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it("reads the preloaded manifest first, then skips every cache", async () => {
		fetchMock.mockResolvedValue(answer(manifest(["Example"])));
		const releases = await freshReleases();
		await releases.load();
		expect(fetchMock).toHaveBeenLastCalledWith("/releases/current.json", {});
		vi.advanceTimersByTime(10_001);
		releases.refreshIfStale();
		await releases.load();
		expect(fetchMock).toHaveBeenLastCalledWith("/releases/current.json", { cache: "no-store" });
	});

	it("builds each app's frame address from the tools origin", async () => {
		fetchMock.mockResolvedValue(answer(manifest(["Example"])));
		const releases = await freshReleases();
		await releases.load();
		expect(releases.status()).toBe("ready");
		expect(releases.environment()).toBe("staging");
		expect(releases.find("example")?.frameSrc).toBe(`https://example.tools.example/${BUILD}/`);
	});

	it("gives a desktop app's downloads their addresses on its origin", async () => {
		const body = manifest(["Example", "Editor"]);
		const download = { os: "linux", arch: "x86_64", size: 9, sha256: "f".repeat(64) } as const;
		const editor = body.release?.tools[1];
		if (editor !== undefined) editor.downloads = [{ ...download, file: "editor-linux.tar.gz" }];
		fetchMock.mockResolvedValue(answer(body));
		const releases = await freshReleases();
		await releases.load();
		expect(releases.find("example")?.downloads).toEqual([]);
		expect(releases.find("editor")?.downloads).toEqual([
			{ ...download, url: `https://editor.tools.example/${BUILD}/editor-linux.tar.gz` },
		]);
	});

	it("gives an app its version and changes, or none", async () => {
		const body = manifest(["Example", "Editor"]);
		const changes = [
			{ version: "0.1.47", date: "2026-11-14T18:35:20+00:00", added: ["Zoom"], fixed: [] },
		];
		const editor = body.release?.tools[1];
		if (editor !== undefined) Object.assign(editor, { version: "0.1.47", changes });
		fetchMock.mockResolvedValue(answer(body));
		const releases = await freshReleases();
		await releases.load();
		expect(releases.find("editor")).toMatchObject({ version: "0.1.47", changes });
		expect(releases.find("example")).toMatchObject({ version: null, changes: [] });
	});

	it("keeps the Openware app out of the apps, and finds it by its own id", async () => {
		const body = manifest(["Example", "Openware"]);
		const download = { os: "windows", arch: "x86_64", size: 9, sha256: "f".repeat(64) } as const;
		const openware = body.release?.tools[1];
		if (openware !== undefined) {
			openware.id = OPENWARE_APP_ID;
			openware.downloads = [{ ...download, file: "openware-windows-x86_64.exe" }];
		}
		fetchMock.mockResolvedValue(answer(body));
		const module = await import("./releases.ts");
		expect(module.OPENWARE_APP_ID).toBe(OPENWARE_APP_ID);
		const releases = await freshReleases();
		expect(releases.openwareApp()).toBeUndefined();
		await releases.load();
		expect(releases.tools().map((tool) => tool.id)).toEqual(["example"]);
		expect(releases.openwareApp()?.downloads[0]?.url).toBe(
			`https://openware.tools.example/${BUILD}/openware-windows-x86_64.exe`,
		);
		expect(releases.find("openware")).toBe(releases.openwareApp());
	});

	it("tells a browser app with a desktop version from a desktop app", async () => {
		const body = manifest(["Viewer", "Editor", "Example"]);
		const download = { os: "linux", arch: "x86_64", size: 9, sha256: "f".repeat(64) } as const;
		const [viewer, editor] = body.release?.tools ?? [];
		if (viewer !== undefined) {
			viewer.downloads = [{ ...download, file: "viewer-linux-x86_64.tar.gz" }];
			viewer.browser = true;
		}
		if (editor !== undefined) editor.downloads = [{ ...download, file: "editor.tar.gz" }];
		fetchMock.mockResolvedValue(answer(body));
		const releases = await freshReleases();
		await releases.load();
		const shown = releases.tools().map((tool) => [tool.id, tool.browser, tool.downloads.length]);
		expect(shown).toEqual([
			["viewer", true, 1],
			["editor", false, 1],
			["example", true, 0],
		]);
		expect(releases.find("viewer")?.downloads[0]?.url).toBe(
			`https://viewer.tools.example/${BUILD}/viewer-linux-x86_64.tar.gz`,
		);
	});

	it("reports an error when the first read fails", async () => {
		fetchMock.mockResolvedValue(new Response("down", { status: 503 }));
		const releases = await freshReleases();
		await releases.load();
		expect(releases.status()).toBe("error");
		expect(releases.tools()).toEqual([]);
	});

	it("keeps the last release when a later read fails", async () => {
		fetchMock.mockResolvedValueOnce(answer(manifest(["Example"])));
		fetchMock.mockRejectedValueOnce(new TypeError("offline"));
		const releases = await freshReleases();
		await releases.load();
		vi.advanceTimersByTime(10_001);
		releases.refreshIfStale();
		await releases.load();
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(releases.status()).toBe("ready");
		expect(releases.tools().map((tool) => tool.name)).toEqual(["Example"]);
	});

	it("keeps every app object when a reread finds the same release", async () => {
		fetchMock.mockImplementation(async () => answer(manifest(["Example", "Editor"])));
		const releases = await freshReleases();
		await releases.load();
		const before = releases.find("example");
		const list = releases.tools();
		vi.advanceTimersByTime(10_001);
		releases.refreshIfStale();
		await releases.load();
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(releases.find("example")).toBe(before);
		expect(releases.tools()).toBe(list);
		expect(releases.status()).toBe("ready");
	});

	it("replaces the apps when a reread finds another release", async () => {
		fetchMock.mockImplementationOnce(async () => answer(manifest(["Example", "Editor"])));
		fetchMock.mockImplementationOnce(async () => answer(manifest(["Example"])));
		const releases = await freshReleases();
		await releases.load();
		const before = releases.find("example");
		vi.advanceTimersByTime(10_001);
		releases.refreshIfStale();
		await releases.load();
		expect(releases.find("example")).not.toBe(before);
		expect(releases.find("editor")).toBeUndefined();
	});

	it("keeps the last release when a later read is not a manifest", async () => {
		fetchMock.mockImplementationOnce(async () => answer(manifest(["Example"])));
		fetchMock.mockImplementationOnce(async () => new Response("<!doctype html>"));
		fetchMock.mockImplementationOnce(async () => answer(manifest(["Example", "Editor"])));
		const releases = await freshReleases();
		await releases.load();
		for (const expected of [["Example"], ["Example", "Editor"]]) {
			vi.advanceTimersByTime(10_001);
			releases.refreshIfStale();
			await releases.load();
			expect(releases.tools().map((tool) => tool.name)).toEqual(expected);
		}
	});

	it("rereads only after ten seconds", async () => {
		fetchMock.mockImplementation(async () => answer(manifest(["Example"])));
		const releases = await freshReleases();
		await releases.load();
		vi.advanceTimersByTime(9_000);
		releases.refreshIfStale();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1_001);
		releases.refreshIfStale();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});

describe("watching releases", () => {
	const fetchMock = vi.fn<typeof fetch>();
	let visibility: DocumentVisibilityState;
	let stop = () => {};

	beforeEach(() => {
		vi.useFakeTimers();
		fetchMock.mockReset();
		fetchMock.mockImplementation(async () => answer(manifest(["Example"])));
		vi.stubGlobal("fetch", fetchMock);
		visibility = "visible";
		vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
	});
	afterEach(() => {
		stop();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	async function watch() {
		vi.resetModules();
		const { releases, watchReleases, POLL_MS } = await import("./releases.ts");
		stop = watchReleases();
		await releases.load();
		return { releases, POLL_MS };
	}

	it("rereads on a timer while the tab is visible, with no focus or navigation", async () => {
		const { POLL_MS } = await watch();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	it("drops a tool that was turned off from a tab that stayed inside it", async () => {
		const { releases, POLL_MS } = await watch();
		expect(releases.find("example")).toBeDefined();
		fetchMock.mockImplementation(async () => answer(manifest([])));
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(releases.find("example")).toBeUndefined();
	});

	it("leaves a hidden tab alone, and rereads once it is shown again", async () => {
		const { POLL_MS } = await watch();
		visibility = "hidden";
		await vi.advanceTimersByTimeAsync(POLL_MS * 3);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		visibility = "visible";
		document.dispatchEvent(new Event("visibilitychange"));
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("stops rereading when the watch is stopped", async () => {
		const { POLL_MS } = await watch();
		stop();
		window.dispatchEvent(new Event("focus"));
		await vi.advanceTimersByTimeAsync(POLL_MS * 2);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});
