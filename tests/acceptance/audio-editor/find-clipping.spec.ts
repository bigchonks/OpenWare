import { expect, test } from "@openware/e2e";
import type { Locator } from "@playwright/test";
import {
	applyEffect,
	button,
	choose,
	dialog,
	expectTracks,
	openWith,
	parseSpan,
	selectAll,
	track,
	trackArea,
} from "./support.ts";

/** The names of every group in `scope`, read in one pass since a track can hold hundreds of labels. */
async function groupNames(scope: Locator): Promise<string[]> {
	return scope.getByRole("group").evaluateAll((groups) =>
		groups.map((group) => {
			const label = group.getAttribute("aria-label");
			if (label !== null) return label;
			const ids = group.getAttribute("aria-labelledby");
			if (ids === null) return group.textContent?.trim() ?? "";
			return ids
				.split(/\s+/)
				.map((id) => group.ownerDocument.getElementById(id)?.textContent ?? "")
				.join(" ")
				.trim();
		}),
	);
}

test("audio.find-clipping.runs", async ({ page }) => {
	const tool = await openWith(page, "clipped.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Analyze", "Find Clipping"]);
	await expect
		.poll(async () =>
			(await groupNames(trackArea(tool))).filter(
				(name) => parseSpan(name) === undefined && name !== "clipped",
			),
		)
		.toEqual(["Clipping"]);
	const labels = async () =>
		(await groupNames(track(tool, "Clipping"))).flatMap((name) => parseSpan(name) ?? []);
	await expect.poll(async () => (await labels()).length).toBe(880);
	const found = (await labels()).sort((a, b) => a.start - b.start);
	expect(found.every((label) => label.name === "Clipped")).toBe(true);
	expect(found[0]?.start).toBeLessThanOrEqual(0.002);
});

test("audio.find-clipping.none", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Analyze", "Find Clipping");
	await button(dialog(tool, "Find Clipping"), "Apply").click();
	await expect(
		tool
			.getByRole("dialog")
			.or(tool.getByRole("alert"))
			.filter({ hasText: /no clipping/i })
			.first(),
	).toBeVisible();
	await expectTracks(tool, ["tone"]);
});
