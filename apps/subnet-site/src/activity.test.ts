import { expect, it } from "vitest";
import { mergeActivity } from "./activity.ts";
import type { LedgerRecord } from "./api.ts";
import { mergeTitle } from "./pages/overview-page.tsx";

const record = (kind: LedgerRecord["kind"], body: Record<string, unknown>): LedgerRecord => ({
	seq: 1,
	kind,
	round: 7,
	body,
	prev_hash: "",
	hash: "",
	signature: "",
	signer: "",
});

it("lists miners' and the owner's merges, and nothing else", () => {
	const listed = mergeActivity([
		record("merge", {
			project: "press",
			hotkey: "5Fminer",
			criteria: ["press.crop.edges", "press.crop.ratio", "press.tabs.set"],
			bugs: ["press.crop.bug-x"],
		}),
		record("control", { action: "owner_merge", target: "slides", criteria: [], bugs: [] }),
		record("control", { action: "pause", target: "slides" }),
		record("round", {}),
	]);
	expect(listed).toMatchObject([
		{ app: "press", hotkey: "5Fminer", criteria: 3, bugs: 1, round: 7 },
		{ app: "slides", hotkey: "", criteria: 0, features: [] },
	]);
	expect(listed[0]?.features.map(({ name }) => name)).toEqual(["Crop", "Tabs"]);
});

it.each([
	[["a.one"], 0, "One"],
	[["a.one", "a.two"], 0, "One and Two"],
	[["a.one", "a.two", "a.three", "a.four"], 0, "One, Two and 2 more"],
	[[], 2, "2 bugs fixed"],
	[[], 0, "Other changes"],
])("titles a merge of %j with %i bugs as %j", (features, bugs, title) => {
	const criteria = features.map((id) => `${id}.done`);
	const [merge] = mergeActivity([
		record("merge", { project: "a", criteria, bugs: Array.from({ length: bugs }, () => "a.b.c") }),
	]);
	expect(merge && mergeTitle(merge)).toBe(title);
});
