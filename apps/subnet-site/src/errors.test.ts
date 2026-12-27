import { describe, expect, it } from "vitest";
import { ApiError, describeFailure, errorDetail, TIMED_OUT, UNREACHABLE } from "./errors.ts";

describe("errorDetail", () => {
	it("uses a string detail", () => {
		expect(errorDetail(409, { detail: "Submission is not merged" })).toBe(
			"Submission is not merged",
		);
	});

	it("joins validation messages", () => {
		const body = { detail: [{ msg: "Field required" }, { msg: "Input should be a string" }] };
		expect(errorDetail(422, body)).toBe("Field required; Input should be a string");
	});

	it("uses the release service's error field", () => {
		expect(errorDetail(409, { error: "Already current" })).toBe("Already current");
	});

	it("falls back to the status", () => {
		expect(errorDetail(500, null)).toBe("Request failed with status 500");
		expect(errorDetail(400, { detail: [] })).toBe("Request failed with status 400");
	});
});

describe("describeFailure", () => {
	const url = { baseUrl: "http://127.0.0.1:8000", token: "", service: "coordinator" };

	it("explains an unreachable coordinator", () => {
		expect(describeFailure(new ApiError(UNREACHABLE, "TypeError"), url)).toBe(
			"Cannot reach the coordinator at http://127.0.0.1:8000.",
		);
	});

	it("explains a request that timed out", () => {
		expect(describeFailure(new ApiError(TIMED_OUT, "No answer"), url)).toBe(
			"The coordinator at http://127.0.0.1:8000 did not answer in time.",
		);
	});

	it("explains a rejected owner key", () => {
		expect(describeFailure(new ApiError(401, "Admin token required"), url)).toContain(
			"coordinator no longer accepts the owner key",
		);
	});

	it("passes other API errors through", () => {
		expect(describeFailure(new ApiError(409, "Already reverted"), url)).toBe("Already reverted");
	});

	it("shows only the message of any other error", () => {
		expect(describeFailure(new Error("Enter a tool ID."), url)).toBe("Enter a tool ID.");
		expect(describeFailure("stopped", url)).toBe("stopped");
	});
});
