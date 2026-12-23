import { describe, expect, it } from "vitest";
import { completedText } from "./completed-text.ts";

describe("completedText", () => {
	it("goes on with the first name that starts as typed, keeping the letters typed", () => {
		expect(completedText("la", ["Inter", "Lato", "Latin"])).toBe("lato");
	});

	it("leaves a name of no font and an empty box as they are", () => {
		expect(completedText("Garamond", ["Inter"])).toBe("Garamond");
		expect(completedText("", ["Inter"])).toBe("");
	});
});
