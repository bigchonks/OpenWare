import { type Component, onMount, Show } from "solid-js";
import { currentSlide, presentation } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import type { SlideDrawing } from "../../../model/presentation.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { FittedRegion } from "../../../shared/ui/fitted-region.tsx";
import { t } from "../../../text.ts";
import { isAtEnd } from "../state.ts";
import "./reading-view.css";

/** The show's keys that go on and those that go back. */
const NEXT = ["n", "PageDown", "ArrowRight", "ArrowDown", "Enter", " "];
const PREVIOUS = ["p", "PageUp", "ArrowLeft", "ArrowUp", "Backspace"];

/** The command that a key of the show runs, if it is one. */
function keyCommand({ key, ctrlKey, metaKey, altKey }: KeyboardEvent): string | undefined {
	if (ctrlKey || metaKey || altKey) return undefined;
	const name = key.length === 1 ? key.toLowerCase() : key;
	if (NEXT.includes(name)) return "show.next";
	return PREVIOUS.includes(name) ? "show.previous" : undefined;
}

/** Runs what clicks and the show's keys do while the slide has the focus, which it takes as the view opens. */
function ReadingInput(props: { session: Session; region: HTMLElement | undefined }) {
	listen(
		() => props.region,
		"click",
		() => runCommand(props.session, "show.next"),
	);
	listen(
		() => props.region,
		"keydown",
		(event) => {
			const command = keyCommand(event);
			if (command === undefined) return;
			event.preventDefault();
			runCommand(props.session, command);
		},
	);
	onMount(() => props.region?.focus({ preventScroll: true }));
	return null;
}

/** The current slide alone, as the show draws it, filling the workspace. `slideView` draws it. */
export function ReadingView(props: {
	session: Session;
	slideView: Component<{ slide: SlideDrawing; scale: number; isShow: true }>;
}) {
	return (
		<FittedRegion
			class="reading-view"
			label={t("view.reading")}
			page={presentation()?.size ?? { width: 0, height: 0 }}
			margin={0}
		>
			{(scale, region) => (
				<>
					<Show
						when={!isAtEnd() && currentSlide()}
						fallback={<p class="reading-view__end">{t("show.end-screen")}</p>}
					>
						{(slide) => <props.slideView slide={slide()} scale={scale()} isShow />}
					</Show>
					<ReadingInput session={props.session} region={region()} />
				</>
			)}
		</FittedRegion>
	);
}
