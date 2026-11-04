import { render, screen } from "@solidjs/testing-library";
import { createFakePlatform } from "@suite/tool-sdk/testing";
import { describe, expect, it } from "vitest";
import { MergePanel } from "./merge-panel.tsx";

describe("MergePanel", () => {
	it("starts empty with merging turned off", () => {
		const platform = createFakePlatform();
		render(() => <MergePanel suite={platform.suite} />);
		expect(screen.getByText("No files added yet.")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Merge" }).hasAttribute("disabled")).toBe(true);
	});
});
