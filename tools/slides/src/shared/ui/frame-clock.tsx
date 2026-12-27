import { createEffect, onCleanup } from "solid-js";

/** Tells the time that passes from one frame of the window to the next, in seconds, while it runs. */
export function FrameClock(props: { isRunning: boolean; onPass: (seconds: number) => void }) {
	createEffect(() => {
		if (!props.isRunning) return;
		let last = performance.now();
		let request = requestAnimationFrame(function advance(now) {
			request = requestAnimationFrame(advance);
			const seconds = Math.max(0, now - last) / 1000;
			last = now;
			props.onPass(seconds);
		});
		onCleanup(() => cancelAnimationFrame(request));
	});
	return null;
}
