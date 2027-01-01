import { describe, expect, it } from "vitest";
import type { SpecFeature, SpecProject } from "./api.ts";
import { appProgress, nextPicks, stageOf, wholePercent } from "./progress.ts";

function feature(id: string, met: number, total: number, rest: Partial<SpecFeature> = {}) {
	return {
		id,
		priority: 1,
		value: 100,
		depends_on: [],
		summary: id,
		criteria: Array.from({ length: total }, (_, i) => ({ id: `${id}.c${i}`, met: i < met })),
		...rest,
	};
}

const project = (features: SpecFeature[], rest: Partial<SpecProject> = {}): SpecProject => ({
	emission_share: 0,
	paused: false,
	features,
	bugs: [],
	...rest,
});

describe("wholePercent", () => {
	it.each([
		[0, 0, 0],
		[0, 10, 0],
		[1, 1000, 1],
		[341, 1048, 32],
		[999, 1000, 99],
		[10, 10, 100],
	])("%i of %i is %i", (done, total, expected) => {
		expect(wholePercent(done, total)).toBe(expected);
	});
});

describe("appProgress", () => {
	it("tells complete, ready and waiting features apart", () => {
		const progress = appProgress(
			project([
				feature("a.done", 2, 2),
				feature("a.part", 1, 2, { depends_on: ["a.done"] }),
				feature("a.later", 0, 1, { depends_on: ["a.done", "a.part"] }),
				feature("a.early", 1, 1, { depends_on: ["a.part"] }),
			]),
		);
		expect(progress.features.map(({ state }) => state)).toEqual([
			"complete",
			"ready",
			"waiting",
			"complete",
		]);
		expect(progress.features[2]?.waitingOn).toEqual(["a.part"]);
		expect(progress).toMatchObject({ met: 4, total: 6, percent: 66, complete: 2 });
	});

	it("counts the bugs still open", () => {
		// biome-ignore lint/suspicious/noThenProperty: the field of a scenario in the coordinator's answer.
		const bug = { feature: "a.x", severity: "low", summary: "", given: "", when: "", then: "" };
		const bugs = [
			{ ...bug, id: "a.x.one", fixed: true },
			{ ...bug, id: "a.x.two", fixed: false },
		] as SpecProject["bugs"];
		expect(appProgress(project([], { bugs })).openBugs).toBe(1);
	});
});

describe("nextPicks", () => {
	const ids = (projects: Record<string, SpecProject>, limit = 9) =>
		nextPicks({ main_commit: "", projects }, limit).map((pick) => pick.feature.id);

	it("puts the most valuable first, then those closest to complete", () => {
		const features = [
			feature("a.small", 1, 2, { value: 50, priority: 2 }),
			feature("a.fresh", 0, 2),
			feature("a.close", 1, 2),
			feature("a.done", 1, 1),
			feature("a.blocked", 0, 1, { depends_on: ["a.fresh"] }),
		];
		expect(ids({ a: project(features) })).toEqual(["a.close", "a.fresh", "a.small"]);
		expect(ids({ a: project(features) }, 1)).toEqual(["a.close"]);
	});

	it("leaves out paused apps, and apps without emission while another has some", () => {
		const free = project([feature("free.x", 0, 1)]);
		const paid = project([feature("paid.x", 0, 1, { value: 10 })], { emission_share: 1 });
		expect(ids({ free, paid })).toEqual(["paid.x"]);
		expect(ids({ free, paid: { ...paid, paused: true } })).toEqual(["free.x"]);
	});
});

it("calls an app an alpha until half of it is built and a beta until nearly all is", () => {
	expect([0, 49, 50, 89, 90, 100].map(stageOf)).toEqual([
		"Alpha",
		"Alpha",
		"Beta",
		"Beta",
		null,
		null,
	]);
});
