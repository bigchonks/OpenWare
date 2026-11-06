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
