import { For, type JSX } from "solid-js";
import { themeColour } from "../../../model/colour.ts";
import { presentation } from "../../../model/document.ts";
import type { DrawnFill } from "../../../model/fill.ts";
import type { DrawnSlide } from "../../../model/presentation.ts";
import { findChild } from "../../../model/xml.ts";
import { cssColour } from "../logic/css-colour.ts";
import { cssGradient } from "../logic/css-gradient.ts";
import { imageUrl } from "../state.ts";
import { ObjectView } from "./object-view.tsx";
import "./slide-view.css";

/** A slide's background as CSS. */
function backgroundStyle({ colour, gradient, image }: DrawnFill): JSX.CSSProperties {
	if (gradient !== null) return { "background-image": cssGradient(gradient) };
	const url = image === null ? undefined : imageUrl(image);
	if (url !== undefined) return { "background-image": `url("${url}")` };
	return { "background-color": colour === null ? undefined : cssColour(colour) };
}

/** The colour of the frames that empty placeholders show: that of the slide's text, as its master maps it. */
function textColour({ master }: DrawnSlide): string {
	const map = findChild(master.root, "p:clrMap")?.attributes ?? {};
	return cssColour(themeColour("tx1", { theme: master.theme, map, images: new Map() }));
}

/**
 * A slide as the show draws it, `scale` pixels per point. With `editing` it shows the prompts of
 * its empty placeholders too and names its objects for assistive technology; without, it is a picture.
 */
export function SlideView(props: { slide: DrawnSlide; scale: number; editing?: boolean }) {
	const size = () => presentation()?.size ?? { width: 0, height: 0 };
	return (
		<div
			class="slide-view"
			aria-hidden={props.editing ? undefined : "true"}
			style={{
				width: `${size().width * props.scale}px`,
				height: `${size().height * props.scale}px`,
			}}
		>
			<div
				class="slide-view__page"
				style={{
					width: `${size().width}px`,
					height: `${size().height}px`,
					transform: `scale(${props.scale})`,
					color: textColour(props.slide),
					...backgroundStyle(props.slide.background),
				}}
			>
				<div aria-hidden="true">
					<For each={props.slide.behind}>
						{(object) => <ObjectView object={object} prompts={false} />}
					</For>
				</div>
				<For each={props.slide.objects}>
					{(object) => <ObjectView object={object} prompts={props.editing ?? false} />}
				</For>
			</div>
		</div>
	);
}
