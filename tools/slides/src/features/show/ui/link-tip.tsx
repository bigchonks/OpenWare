import { createSignal, Show } from "solid-js";
import { listen } from "../../../model/listen.ts";
import "./link-tip.css";

/** How far below the pointer the ScreenTip starts, in pixels, so that the pointer does not cover it. */
const BELOW_POINTER = 20;

/** A ScreenTip and where the pointer is. */
interface Tip {
	readonly text: string;
	readonly x: number;
	readonly y: number;
}

/** The ScreenTip of the link at an event of the pointer, or null where there is none. */
function tipAt({ target, clientX, clientY }: PointerEvent): Tip | null {
	if (!(target instanceof Element)) return null;
	const text = target.closest("[data-link]")?.getAttribute("data-screen-tip") ?? "";
	return text === "" ? null : { text, x: clientX, y: clientY };
}

/** The ScreenTip of the link that the pointer is over in `region`, the running show. */
export function LinkTip(props: { region: HTMLElement | undefined }) {
	const [tip, setTip] = createSignal<Tip | null>(null);
	const region = () => props.region;
	listen(region, "pointermove", (event) => setTip(tipAt(event)));
	listen(region, "pointerleave", () => setTip(null));
	listen(region, "click", () => setTip(null));
	return (
		<Show when={tip()}>
			{(shown) => (
				<p
					role="tooltip"
					class="link-tip"
					style={{ left: `${shown().x}px`, top: `${shown().y + BELOW_POINTER}px` }}
				>
					{shown().text}
				</p>
			)}
		</Show>
	);
}
