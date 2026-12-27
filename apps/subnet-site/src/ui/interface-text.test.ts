import { expect, it } from "vitest";
import { argFacts, controlPlace } from "./interface-text.tsx";

it("says where a control is", () => {
	expect(controlPlace({ role: "menuitem", name: "Fit", menu: ["Picture", "Crop"] })).toBe(
		"Picture > Crop menu",
	);
	expect(controlPlace({ role: "slider", name: "Gain", dialog: "Amplify" })).toBe("Amplify dialog");
	expect(controlPlace({ role: "button", name: "Save" })).toBe("");
});

it("writes a setting's default, range and options", () => {
	expect(argFacts({ name: "gain", about: "", default: 0, min: -10, max: 10 })).toBe(
		"default 0; -10 to 10",
	);
	expect(argFacts({ name: "on", about: "", default: false, options: ["a", "b"] })).toBe(
		"default false; one of a, b",
	);
	expect(argFacts({ name: "x", about: "" })).toBe("");
});
