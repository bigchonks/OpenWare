import { type ComponentProps, For, Index, Show } from "solid-js";
import { themeColour } from "../../../model/colour.ts";
import { colourContext } from "../../../model/colour-context.ts";
import { colouredObject } from "../../../model/coloured-object.ts";
import { presentation } from "../../../model/document.ts";
import type { LooksOf } from "../../../model/object-looks.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import type { SlideDrawing } from "../../../model/presentation.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { BackgroundPaint } from "./background-paint.tsx";
import { ObjectView } from "./object-view.tsx";
import "./slide-view.css";

/** The colour of the frames that empty placeholders show: that of the slide's text, as its master maps it. */
function textColour({ master }: SlideDrawing): string {
	return cssColour(themeColour("tx1", colourContext(master)));
}

/** What a slide is drawn on, which shows through a transparent background. */
const PAPER = "#FFFFFF";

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
	/** Leaves out the slide's background, for what lies on it alone. */
	isBare?: boolean;
	/** How the effects of the slide draw its objects now; left out, they are as they are. */
	looksOf?: LooksOf | undefined;
	/** Draws what an empty placeholder offers to fill it with, with `editing`. */
	offers?: ComponentProps<typeof ObjectView>["offers"];
	/** The page's size in points, for one that is no slide. */
	size?: { readonly width: number; readonly height: number };
}) {
	const background = () => props.slide.background;
	const backgroundColour = () => {
		const { colour } = background();
		return colour === null || props.isBare ? undefined : cssColour(colour);
	};
	/** An object in the colours that effects give it now. */
	const painted = (object: DrawnObject) => {
		const looks = props.looksOf?.(object);
		if (looks === undefined) return object;
		return colouredObject(object, looks, colourContext(props.slide.master));
	};
	const size = () => props.size ?? presentation()?.size ?? { width: 0, height: 0 };
	return (
		<div
			class="slide-view"
			aria-hidden={props.editing || props.isShow ? undefined : "true"}
			style={{
				width: `${size().width * props.scale}px`,
				height: `${size().height * props.scale}px`,
				"background-color": props.isBare ? undefined : PAPER,
			}}
		>
			<div
				class="slide-view__page"
				style={{
					width: `${size().width}px`,
					height: `${size().height}px`,
					transform: `scale(${props.scale})`,
					color: textColour(props.slide),
					"background-color": backgroundColour(),
				}}
			>
				<Show when={!props.isBare}>
					<BackgroundPaint fill={background()} size={size()} />
				</Show>
				<div aria-hidden="true">
					<For each={props.slide.behind}>
						{(object) => <ObjectView object={object} background={background()} editing={false} />}
					</For>
				</div>
				{/* By index, so that an object keeps its element, and the focus in it, as its text changes. */}
				<Index each={props.slide.objects}>
					{(object) => (
						<ObjectView
							object={painted(object())}
							background={background()}
							editing={props.editing ?? false}
							offers={props.offers}
							looksOf={props.looksOf}
						/>
					)}
				</Index>
			</div>
		</div>
	);
}
