import { type ComponentProps, For, Index } from "solid-js";
import { themeColour } from "../../../model/colour.ts";
import { presentation } from "../../../model/document.ts";
import { imageUrl } from "../../../model/image-url.ts";
import type { SlideDrawing } from "../../../model/presentation.ts";
import { findChild } from "../../../model/xml.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { backgroundStyle } from "../logic/background-style.ts";
import { ObjectView } from "./object-view.tsx";
import "./slide-view.css";

/** The colour of the frames that empty placeholders show: that of the slide's text, as its master maps it. */
function textColour({ master }: SlideDrawing): string {
	const map = findChild(master.root, "p:clrMap")?.attributes ?? {};
	return cssColour(themeColour("tx1", { theme: master.theme, map, images: new Map() }));
}

/**
 * A slide as the show draws it, `scale` pixels per point. With `editing` it shows the prompts of
 * its empty placeholders too, and its objects can be selected and edited; without, it is a picture,
 * unless it is the slide that a show has on screen.
 */
export function SlideView(props: {
	slide: SlideDrawing;
	scale: number;
	editing?: boolean;
	isShow?: boolean;
	/** How opaque the show draws an object and the paragraphs of its text now; left out, all are fully shown. */
	opacitiesOf?: ComponentProps<typeof ObjectView>["opacitiesOf"];
	/** Draws what an empty placeholder offers to fill it with, with `editing`. */
	offers?: ComponentProps<typeof ObjectView>["offers"];
	/** The page's size in points, for one that is no slide. */
	size?: { readonly width: number; readonly height: number };
}) {
	const background = () => props.slide.background;
	const backgroundUrl = () => {
		const { image } = background();
		return image === null ? undefined : imageUrl(image);
	};
	const size = () => props.size ?? presentation()?.size ?? { width: 0, height: 0 };
	return (
		<div
			class="slide-view"
			aria-hidden={props.editing || props.isShow ? undefined : "true"}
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
					...backgroundStyle(background(), backgroundUrl()),
				}}
			>
				<div aria-hidden="true">
					<For each={props.slide.behind}>
						{(object) => <ObjectView object={object} background={background()} editing={false} />}
					</For>
				</div>
				{/* By index, so that an object keeps its element, and the focus in it, as its text changes. */}
				<Index each={props.slide.objects}>
					{(object) => (
						<ObjectView
							object={object()}
							background={background()}
							editing={props.editing ?? false}
							offers={props.offers}
							opacitiesOf={props.opacitiesOf}
						/>
					)}
				</Index>
			</div>
		</div>
	);
}
