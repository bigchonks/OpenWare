import { createSignal, For, type JSX, Show } from "solid-js";
import { type Args, runCommand } from "../../../model/command.ts";
import { type Clip, project, type Track } from "../../../model/project.ts";
import { snapped } from "../../../model/snap.ts";
import { moveCommand, stretchCommand, trimCommand } from "../state.ts";
import "./clip-grip.css";

type Edge = "start" | "end";
type Box = { left: number; width: number; top: number };

/** A drag on a clip: track, clip, the edge it trims or stretches (none to move), and preview. */
interface Grip {
	track: Track;
	clip: Clip;
	edge?: Edge;
	preview: (box?: Box) => void;
}

const EDGES = ["start", "end"] as const;

const indicesOf = ({ track, clip }: Grip) => ({
	track: project.tracks.indexOf(track),
	clip: track.clips.indexOf(clip),
});
const secondsPerPixel = () => (project.view.end - project.view.start) / project.view.width;

const boxFor = (edge: Edge | undefined, width: number) => (dx: number, dy: number) => {
	if (edge === "start") return { left: dx, width: Math.max(0, width - dx), top: 0 };
	if (edge === "end") return { left: 0, width: Math.max(0, width + dx), top: 0 };
	return { left: dx, width, top: dy };
};

function ontoAt(event: PointerEvent, track: Track): Args {
	const group = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-track-id]");
	const target = project.tracks.findIndex(
		({ id }) => String(id) === group?.getAttribute("data-track-id"),
	);
	return target < 0 || project.tracks[target] === track ? {} : { onto: target };
}

/** Follows the pointer from `down` to release, calling `during` with the offset, `drop` at release. */
function follow(
	down: PointerEvent,
	during: (dx: number, dy: number) => void,
	drop: (dx: number, up: PointerEvent) => void,
): void {
	const move = (event: PointerEvent) =>
		during(event.clientX - down.clientX, event.clientY - down.clientY);
	document.addEventListener("pointermove", move);
	const release = (up: PointerEvent) => {
		document.removeEventListener("pointermove", move);
		drop(up.clientX - down.clientX, up);
	};
	document.addEventListener("pointerup", release, { once: true });
}

function dropEdge(grip: Grip, edge: Edge, [dx, alt]: [number, boolean]): void {
	const to = snapped(grip.clip[edge] + dx * secondsPerPixel());
	runCommand(alt ? stretchCommand : trimCommand, { ...indicesOf(grip), edge, to });
}

function dropClip(grip: Grip, down: PointerEvent, [dx, up]: [number, PointerEvent]): void {
	if (grip.edge !== undefined) {
		if (dx !== 0) dropEdge(grip, grip.edge, [dx, down.altKey]);
		return;
	}
	const onto = down.shiftKey ? {} : ontoAt(up, grip.track);
	const by = snapped(grip.clip.start + dx * secondsPerPixel()) - grip.clip.start;
	if (dx !== 0 || "onto" in onto)
		runCommand(moveCommand, { ...indicesOf(grip), by, all: down.shiftKey, ...onto });
}

function startClipDrag(down: PointerEvent, grip: Grip): void {
	if (down.button !== 0 || (down.target as Element).closest("button, input")) return;
	down.preventDefault();
	const box = boxFor(grip.edge, (grip.clip.end - grip.clip.start) / secondsPerPixel());
	follow(
		down,
		(dx, dy) => grip.preview(box(dx, dy)),
		(dx, up) => {
			grip.preview();
			dropClip(grip, down, [dx, up]);
		},
	);
}

/** Clip title bar (`children`): drag moves (Shift: all clips); edges trim, with Alt stretch. */
export function ClipGrip(props: { track: Track; clip: Clip; children: JSX.Element }) {
	const [box, setBox] = createSignal<Box>();
	const grip = (edge?: Edge): Grip => ({
		track: props.track,
		clip: props.clip,
		...(edge && { edge }),
		preview: setBox,
	});
	return (
		<>
			<div class="clip-grip" onPointerDown={(event) => startClipDrag(event, grip())}>
				{props.children}
			</div>
			<For each={EDGES}>
				{(edge) => (
					<span
						class={`clip-grip__edge clip-grip__edge--${edge}`}
						aria-hidden="true"
						onPointerDown={(event) => startClipDrag(event, grip(edge))}
					/>
				)}
			</For>
			<Show when={box()}>
				{(shown) => (
					<div
						class="clip-grip__outline"
						style={{
							left: `${shown().left}px`,
							width: `${shown().width}px`,
							translate: `0 ${shown().top}px`,
						}}
					/>
				)}
			</Show>
		</>
	);
}
