import { afterEach, describe, expect, it, vi } from "vitest";
import { getDashboard, getLedger, getScores, revertMerge, setControl } from "./api.ts";
import { ApiError, UNREACHABLE } from "./errors.ts";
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

afterEach(() => {
	vi.unstubAllGlobals();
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
