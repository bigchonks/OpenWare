import { fireEvent, render, screen } from "@solidjs/testing-library";
import { expect, test, vi } from "vitest";
import { addTrack, project, setProject, type Track } from "../../../model/project.ts";
import { TrackView } from "./track-view.tsx";

test("a right-click on an audio track's waveform is handed on with its track, and one on a label track is not", () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	setProject("tracks", []);
	addTrack("drums", 8000, [new Float32Array(8000)]);
	addTrack("notes", 8000, []);
	setProject("tracks", 1, "labels", []);
	const [drums, notes] = project.tracks as [Track, Track];
	const at: EventTarget[] = [];
	const onContentContextMenu = vi.fn((event: MouseEvent, _: Track) => {
		if (event.currentTarget !== null) at.push(event.currentTarget);
	});
	render(() => (
		<>
			<TrackView track={drums} onContentContextMenu={onContentContextMenu} />
			<TrackView track={notes} onContentContextMenu={onContentContextMenu} />
		</>
	));
	const waveform = screen.getByRole("region", { name: "Waveform" });
	fireEvent.contextMenu(waveform);
	expect(onContentContextMenu).toHaveBeenCalledTimes(1);
	expect(onContentContextMenu.mock.calls[0]?.[1].name).toBe("drums");
	expect(at, "the time of the click is read against the region").toEqual([waveform]);

	const region = screen
		.getByRole("group", { name: "notes" })
		.querySelector(".track-view__waveform");
	expect(region).not.toBeNull();
	if (region !== null) fireEvent.contextMenu(region);
	expect(onContentContextMenu).toHaveBeenCalledTimes(1);
});
