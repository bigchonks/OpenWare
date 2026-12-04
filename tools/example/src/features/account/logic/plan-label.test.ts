import { TEST_USER } from "@openware/tool-sdk/testing";
import { describe, expect, it } from "vitest";
import { planLabel } from "./plan-label.ts";

describe("planLabel", () => {
	it("describes the signed-in user and plan", () => {
		expect(planLabel(TEST_USER)).toBe("Test User (Free plan)");
		expect(planLabel({ ...TEST_USER, plan: "openware" })).toBe("Test User (Openware plan)");
	});

	it("handles a signed-out user", () => {
		expect(planLabel(null)).toBe("Not signed in");
	});
});
