import { type JSX, Show } from "solid-js";
import type { LaidPage } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import "./edited-region.css";

/** The header or footer that is edited, on the page that it is edited on. */
export interface EditedHeader {
	readonly side: "header" | "footer";
	/** The place of its page, from 0. */
	readonly page: number;
	readonly name: string;
}

/** The part of a page that holds its header or footer, its text the children: marked off and named while that is edited. */
export function EditedRegion(props: {
	page: LaidPage;
	/** Undefined while the text is not edited here. */
	edited: EditedHeader | undefined;
	children: JSX.Element;
}) {
	const area = (side: EditedHeader["side"]) => {
		const { top, bottom, height } = props.page;
		return side === "header" ? { top: 0, height: top } : { top: bottom, height: height - bottom };
	};
	return (
		<Show when={props.edited} fallback={props.children}>
			{(edited) => (
				<fieldset
					class={`edited-region edited-region--${edited().side}`}
					aria-label={edited().name}
					style={{
						top: points(area(edited().side).top),
						height: points(area(edited().side).height),
					}}
				>
					<span class="edited-region__name" aria-hidden="true">
						{edited().name}
					</span>
					<div class="edited-region__text" style={{ top: points(-area(edited().side).top) }}>
						{props.children}
					</div>
				</fieldset>
			)}
		</Show>
	);
}
