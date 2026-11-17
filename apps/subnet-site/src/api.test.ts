import { afterEach, describe, expect, it, vi } from "vitest";
import { getDashboard, getLedger, getScores, revertMerge, setControl } from "./api.ts";
import { ApiError, READ_TIMEOUT_MS, TIMED_OUT, UNREACHABLE, WRITE_TIMEOUT_MS } from "./errors.ts";
import { promoteStaging, rollBack, setDisabledTools, setSchedule } from "./release-api.ts";

const coordinator = {
	baseUrl: "http://coordinator.test/",
	token: "secret",
	service: "coordinator",
};
const releases = { baseUrl: "http://releases.test", token: "release", service: "release service" };

function respond(status: number, body: unknown) {
	const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof respond>): [string, RequestInit] {
	return fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
}

/** A request that never answers, and fails as fetch does once its signal is aborted. */
function hang() {
	const fetchMock = vi.fn(
		(_url: string, init: RequestInit) =>
			new Promise<Response>((_resolve, reject) => {
				init.signal?.addEventListener("abort", () =>
					reject(new DOMException("The operation was aborted.", "AbortError")),
				);
			}),
	);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("coordinator client", () => {
	it("sends the admin token only to admin endpoints", async () => {
		const fetchMock = respond(200, { scores: [], weights: {} });
		await getScores(coordinator);
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/scores");
		expect(lastCall(fetchMock)[1].headers).toEqual({});

		await getDashboard(coordinator);
		expect(lastCall(fetchMock)[1].headers).toEqual({ Authorization: "Bearer secret" });
	});

	it("pages the ledger", async () => {
		const fetchMock = respond(200, []);
		await getLedger(coordinator, 49, 50);
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/ledger?after=49&limit=50");
	});

	it("posts revert and control requests as JSON", async () => {
		const fetchMock = respond(200, { commit: "abc" });
		await expect(revertMerge(coordinator, "sub-1", "broke the build")).resolves.toEqual({
			commit: "abc",
		});
		const [url, init] = lastCall(fetchMock);
		expect(url).toBe("http://coordinator.test/v1/admin/revert");
		expect(init.method).toBe("POST");
		expect(JSON.parse(String(init.body))).toEqual({
			submission_id: "sub-1",
			reason: "broke the build",
		});

		await setControl(coordinator, "pause", { target: "pdf-toolkit", on: true, reason: "incident" });
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/admin/controls/pause");
	});

	it("turns error responses into ApiError with the detail", async () => {
		respond(401, { detail: "Admin token required" });
		await expect(getDashboard(coordinator)).rejects.toEqual(
			new ApiError(401, "Admin token required"),
		);
	});

	it("reports network failures as unreachable", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new TypeError("Failed to fetch");
			}),
		);
		await expect(getScores(coordinator)).rejects.toMatchObject({ status: UNREACHABLE });
	});

	it("gives up on a request that never answers", async () => {
		vi.useFakeTimers();
		hang();
		const outcome = expect(getScores(coordinator)).rejects.toMatchObject({ status: TIMED_OUT });
		await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
		await outcome;
	});

	it("gives a change longer to answer than a read", async () => {
		vi.useFakeTimers();
		hang();
		let failure: unknown = null;
		revertMerge(coordinator, "sub-1", "broke the build").catch((error: unknown) => {
			failure = error;
		});
		await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
		expect(failure).toBeNull();
		await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS - READ_TIMEOUT_MS);
		expect(failure).toMatchObject({ status: TIMED_OUT });
	});

	it("gives up when the answer's body never completes", async () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_url: string, init: RequestInit) => ({
				ok: true,
				status: 200,
				json: () =>
					new Promise((_resolve, reject) => {
						init.signal?.addEventListener("abort", () =>
							reject(new DOMException("The operation was aborted.", "AbortError")),
						);
					}),
			})),
		);
		const outcome = expect(getScores(coordinator)).rejects.toMatchObject({ status: TIMED_OUT });
		await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
		await outcome;
	});

	it("does not time out a request that answered", async () => {
		vi.useFakeTimers();
		respond(200, { scores: [], weights: {} });
		await getScores(coordinator);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("rejects a successful answer that is not JSON", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("<!doctype html><title>App</title>", { status: 200 })),
		);
		await expect(getScores(coordinator)).rejects.toEqual(
			new ApiError(200, "The coordinator did not answer with JSON; check its URL."),
		);
	});

	it("reports an answer that breaks off as unreachable", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: true,
				status: 200,
				json: async () => {
					throw new TypeError("network error");
				},
			})),
		);
		await expect(getScores(coordinator)).rejects.toMatchObject({ status: UNREACHABLE });
	});

	it("falls back to the status for an error answer that is not JSON", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("Bad gateway", { status: 502 })),
		);
		await expect(getScores(coordinator)).rejects.toEqual(
			new ApiError(502, "Request failed with status 502"),
		);
	});
});

describe("release service client", () => {
	it("calls the release API with the release token", async () => {
		const fetchMock = respond(200, { promoted: true, release: null });
		await promoteStaging(releases);
		expect(lastCall(fetchMock)[0]).toBe("http://releases.test/admin/promote");
		expect(lastCall(fetchMock)[1]).toMatchObject({
			method: "POST",
			headers: { Authorization: "Bearer release" },
		});

		await rollBack(releases, "production", "20261105T080000Z-00000000");
		expect(lastCall(fetchMock)[0]).toBe(
			"http://releases.test/admin/environments/production/rollback",
		);
		expect(JSON.parse(String(lastCall(fetchMock)[1].body))).toEqual({
			release: "20261105T080000Z-00000000",
		});

		await setSchedule(releases, { enabled: true, hours_utc: [9] });
		expect(lastCall(fetchMock)[1].method).toBe("PUT");

		await setDisabledTools(releases, ["example"]);
		expect(JSON.parse(String(lastCall(fetchMock)[1].body))).toEqual({ tools: ["example"] });
	});

	it("reads the release service's error field", async () => {
		respond(409, { error: "No earlier production release to roll back to" });
		await expect(rollBack(releases, "production", "x")).rejects.toEqual(
			new ApiError(409, "No earlier production release to roll back to"),
		);
	});
});
