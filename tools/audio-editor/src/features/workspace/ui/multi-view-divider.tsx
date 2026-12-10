import { setProject, type Track } from "../../../model/project.ts";

/** The line between a Multi-view track's waveform and spectrogram: dragging moves it, a double-click centres it. */
export function MultiViewDivider(props: { track: Track }) {
	const splitAt = (share: number) =>
		setProject(
			"tracks",
			(each) => each.id === props.track.id,
			"split",
			Math.min(0.9, Math.max(0.1, share)),
		);
	const drag = (event: PointerEvent) => {
		const regions = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll(
			":scope > .track-view__waveform",
		);
		const [upper, lower] = [...(regions ?? [])].map((region) => region.getBoundingClientRect());
		if (upper && lower && event.buttons === 1)
			splitAt((event.clientY - upper.top) / (lower.bottom - upper.top || 1));
	};
	return (
		<div
			class="track-view__divider"
			aria-hidden="true"
			onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
			onPointerMove={drag}
			onDblClick={() => splitAt(0.5)}
		/>
	);
}
