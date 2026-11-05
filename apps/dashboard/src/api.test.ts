import { afterEach, describe, expect, it, vi } from "vitest";
import {
	getDashboard,
	getScores,
	promoteStaging,
	revertMerge,
	rollBack,
	setControl,
	setSchedule,
} from "./api.ts";
import { ApiError, UNREACHABLE } from "./errors.ts";

const connection = { baseUrl: "http://coordinator.test/", token: "secret" };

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

describe("api client", () => {
	it("posts release controls with their reason", async () => {
		const fetchMock = respond(200, { promoted: true, release: null });
		await promoteStaging(connection, "daily");
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/admin/releases/promote");
		expect(JSON.parse(String(lastCall(fetchMock)[1].body))).toEqual({ reason: "daily" });

		await rollBack(connection, "production", null, "broken");
		expect(JSON.parse(String(lastCall(fetchMock)[1].body))).toEqual({
			environment: "production",
			release: null,
			reason: "broken",
		});

		await setSchedule(connection, { enabled: true, hours_utc: [9] }, "daily");
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/admin/releases/schedule");
		expect(lastCall(fetchMock)[1].headers).toMatchObject({ Authorization: "Bearer secret" });
	});

	it("sends the admin token only to admin endpoints", async () => {
		const fetchMock = respond(200, { scores: [], weights: {} });
		await getScores(connection);
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/scores");
		expect(lastCall(fetchMock)[1].headers).toEqual({});

		await getDashboard(connection);
		expect(lastCall(fetchMock)[1].headers).toEqual({ Authorization: "Bearer secret" });
	});

	it("posts revert and control requests as JSON", async () => {
		const fetchMock = respond(200, { commit: "abc" });
		await expect(revertMerge(connection, "sub-1", "broke the build")).resolves.toEqual({
			commit: "abc",
		});
		const [url, init] = lastCall(fetchMock);
		expect(url).toBe("http://coordinator.test/v1/admin/revert");
		expect(init.method).toBe("POST");
		expect(JSON.parse(String(init.body))).toEqual({
			submission_id: "sub-1",
			reason: "broke the build",
		});

		await setControl(connection, "pause", { target: "pdf-toolkit", on: true, reason: "incident" });
		expect(lastCall(fetchMock)[0]).toBe("http://coordinator.test/v1/admin/controls/pause");
	});

	it("turns error responses into ApiError with the detail", async () => {
		respond(401, { detail: "Admin token required" });
		await expect(getDashboard(connection)).rejects.toEqual(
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
		await expect(getScores(connection)).rejects.toMatchObject({ status: UNREACHABLE });
	});
});
