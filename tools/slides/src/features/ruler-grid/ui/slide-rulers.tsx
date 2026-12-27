import { For, type JSX, Show } from "solid-js";
import { currentSlide, presentation } from "../../../model/document.ts";
import { hasRulers } from "../../../model/slide-aids.ts";
import { pageScale } from "../../../model/zoom.ts";
import { t } from "../../../text.ts";
import { cursorMarks, slideCorner } from "../state.ts";
import { Ruler } from "./ruler.tsx";
import "./slide-rulers.css";

/** The indents and tab stops of the paragraph that holds the text cursor, as marks on the horizontal ruler. */
function TextMarks(props: { scale: number }) {
	const across = (at: number) => `translate(${at * props.scale} 0)`;
	return (
		<Show when={cursorMarks()}>
			{(marks) => (
				<g class="slide-rulers__marks">
					<path d="M-4 0h8l-4 6z" transform={across(marks().firstLine)} />
					<path d="M-4 20h8l-4 -6z" transform={across(marks().otherLines)} />
					<For each={marks().tabs}>
						{(at) => <path d="M-1 12h2v5h4v2h-6z" transform={across(at)} />}
					</For>
				</g>
			)}
		</Show>
	);
}

/** The slide editor, given as `children`, with the rulers above and beside it while they show. */
export function SlideRulers(props: { children: JSX.Element }) {
	const size = () => presentation()?.size ?? { width: 0, height: 0 };
	return (
		<div class="slide-rulers">
			<Show when={hasRulers() && currentSlide() !== undefined}>
				<Ruler
					label={t("ruler.horizontal")}
					runs="across"
					length={size().width}
					start={slideCorner().left}
					scale={pageScale()}
				>
					<TextMarks scale={pageScale()} />
				</Ruler>
				<Ruler
					label={t("ruler.vertical")}
					runs="down"
					length={size().height}
					start={slideCorner().top}
					scale={pageScale()}
				/>
			</Show>
			{props.children}
		</div>
	);
}
