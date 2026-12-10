import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addLabelTrack, addTrack, project } from "../../model/project.ts";
import { syncGroups } from "../../model/sync-lock.ts";

const tone = () => new Float32Array(10).fill(0.5);

describe("sync-lock", () => {
	it("groups each run of audio tracks with the label tracks right below them", () => {
		createSession();
		addTrack("a", 10, [tone()]);
		addLabelTrack("A labels");
		addTrack("b", 10, [tone()]);
		addTrack("c", 10, [tone()]);
		expect(syncGroups(project.tracks).map((group) => group.map((track) => track.name))).toEqual([
			["a", "A labels"],
			["b", "c"],
		]);
	});
});
