import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { pushState } from "../../model/history.ts";
import { addTrack } from "../../model/project.ts";

const RATE = 100;
type Session = ReturnType<typeof createSession>;

function trackWithClips(name: string, spans: [number, number][]): void {
	const clips = spans.map(([start, end]) => ({ name, start, end }));
	addTrack(name, RATE, [new Float32Array(RATE * 2).fill(0.5)], clips);
	pushState(`Imported ${name}`, "Import");
}
const clips = (tool: Session, index = 0) => {
	const track = tool.state().tracks[index];
	return track?.kind === "wave" ? track.clips.map(({ start, end }) => [start, end]) : [];
};

test("Editing a clip can move other clips: deleting closes up the time to the next audio", async () => {
	const tool = createSession();
	trackWithClips("gap", [
		[0, 0.5],
		[1, 1.5],
	]);
	await tool.run("select.time", { start: 0, end: 0.25, tracks: [0] });
	await tool.run("edit.delete");
	expect(clips(tool), "later clips stay by default").toEqual([
		[0, 0.25],
		[1, 1.5],
	]);
	await tool.run("history.undo");
	await tool.run("preferences.set", { editingAClipCanMoveOtherClips: true });
	await tool.run("select.time", { start: 0, end: 0.25, tracks: [0] });
	await tool.run("edit.delete");
	expect(clips(tool), "inside a clip, later clips move back by the deleted time").toEqual([
		[0, 0.25],
		[0.75, 1.25],
	]);
	await tool.run("select.clip", { track: 0, clip: 0 });
	await tool.run("edit.delete");
	expect(clips(tool), "a whole clip takes the empty time after it").toEqual([[0, 0.5]]);
});
