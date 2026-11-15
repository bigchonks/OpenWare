import type { ShellManifest } from "@suite/platform/manifest";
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
