import { TEST_USER } from "@suite/tool-sdk/testing";
import { describe, expect, it } from "vitest";
import { planLabel } from "./plan-label.ts";

describe("planLabel", () => {
	it("describes the signed-in user and plan", () => {
		expect(planLabel(TEST_USER)).toBe("Test User (Free plan)");
		expect(planLabel({ ...TEST_USER, plan: "suite" })).toBe("Test User (Suite plan)");
	});

	it("handles a signed-out user", () => {
		expect(planLabel(null)).toBe("Not signed in");
	});
});
