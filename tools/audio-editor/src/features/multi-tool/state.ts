import { interfaceSession } from "../../model/command.ts";
import { followDrag, grabReach } from "../../model/pointer-drag.ts";
import { project, type Track } from "../../model/project.ts";
import { type Press, toolPresses } from "../../model/tool.ts";
import { enveloped } from "../../shared/enveloped.ts";

const REACH = 8;

function nearEnvelope(event: PointerEvent, track: Track): boolean {
	const { left, top, width, height } = (event.currentTarget as Element).getBoundingClientRect();
	const { start, end } = project.view;
	const time = start + ((event.clientX - left) / width) * (end - start);
	const clip = track.clips.find((each) => each.start <= time && time <= each.end);
	if (clip === undefined) return false;
	const half = height / track.channels.length / 2;
	const fromMiddle = Math.abs(((event.clientY - top) % (half * 2)) - half);
	// The line lies as far from the middle as it scales a full-scale sample.
	const [level = 1] = enveloped(Float32Array.of(1), clip, time, 1);
	return Math.abs(fromMiddle - half * level) <= grabReach(event, REACH);
}

function moveClips(down: PointerEvent, track: Track): void {
	const { width } = (down.currentTarget as HTMLElement).getBoundingClientRect();
	const drop = ({ clientX }: PointerEvent) => {
		const by = ((clientX - down.clientX) / width) * (project.view.end - project.view.start);
		const index = project.tracks.findIndex(({ id }) => id === track.id);
		const args = { track: index, clip: 0, by, all: true };
		if (by !== 0)
			interfaceSession()
				.run("clip.move", args)
				.catch(() => undefined);
	};
	followDrag(down, { drop });
}

const pressMulti: Press = (event, track, select) => {
	const press = nearEnvelope(event, track) ? toolPresses.get("envelope") : undefined;
	if (event.ctrlKey || event.metaKey) moveClips(event, track);
	else (press ?? select)(event, track, select);
};
toolPresses.set("multi", pressMulti);
