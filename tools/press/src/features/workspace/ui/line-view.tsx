import { type Accessor, Index, type JSX, Show } from "solid-js";
import { borderStrokes } from "../../../model/border-strokes.ts";
import { allSides, textBoxesIn } from "../../../model/boxed-text.ts";
import { FALLBACKS } from "../../../model/fonts.ts";
import { imageUrl } from "../../../model/image-url.ts";
import type { PlacedLine } from "../../../model/layout.ts";
import type { Label, Segment } from "../../../model/lines.ts";
import { leaderStyle } from "../../../shared/leader-style.ts";
import { points } from "../../../shared/points.ts";
import { segmentStyle } from "../../../shared/segment-style.ts";
import { BorderLines } from "./border-lines.tsx";
import { ParagraphFrameView } from "./paragraph-frame-view.tsx";
import "./line-view.css";

/** The text without the characters that end lines, which some fonts draw as boxes. An object that is drawn leaves its room to the page's objects. */
function shownText({ kind, object, text }: Segment): string {
	if (kind === "text") return text.replaceAll("\v", "").replaceAll("\f", "");
	return kind === "object" ? (object?.text ?? "") : "";
}

function SegmentView(props: { segment: Segment }) {
	const style = () => {
		const { look, face, size, shift, wordSpacing, letterSpacing, width, gap, leader } =
			props.segment;
		return {
			...segmentStyle(look, face, FALLBACKS),
			...leaderStyle(leader),
			width: points(width),
			"margin-inline-start": points(gap),
			top: points(-shift),
			"font-size": points(size),
			"letter-spacing": points(look.spacing + letterSpacing),
			"word-spacing": points(wordSpacing),
		};
	};
	return (
		<span
			class="line-view__text"
			classList={{ "line-view__text--led": props.segment.leader !== "none" }}
			style={style()}
		>
			{shownText(props.segment)}
		</span>
	);
}

/** A paragraph's picture bullet, on the baseline of its first line. */
function PictureLabel(props: { label: Label; image: string }) {
	return (
		<img
			class="line-view__picture"
			alt=""
			src={imageUrl(props.image)}
			style={{
				left: points(props.label.left),
				width: points(props.label.width),
				height: points(props.label.look.size),
			}}
		/>
	);
}

/** A paragraph's bullet or number, on the baseline of its first line. */
function LabelView(props: { label: Label }) {
	const style = () => {
		const { look, face, left } = props.label;
		return {
			...segmentStyle(look, face, FALLBACKS),
			left: points(left),
			"font-size": points(look.size),
		};
	};
	return (
		<span class="line-view__text line-view__label" style={style()}>
			{props.label.text}
		</span>
	);
}

/** Draws on top of a line of text, from the left edge of its column and its own top. */
export type LineLayer = (placed: Accessor<PlacedLine>) => JSX.Element;

/** The boxes round the text of a line. */
function TextBoxes(props: { line: PlacedLine["box"]["line"] }) {
	return (
		<Index each={textBoxesIn(props.line)}>
			{(box) => {
				const area = () => ({
					left: box().left,
					top: 0,
					width: box().width,
					height: props.line.height,
				});
				return (
					<BorderLines area={area()} strokes={borderStrokes(area(), allSides(box().border))} />
				);
			}}
		</Index>
	);
}

/** A line of text in its place on the page. */
export function LineView(props: { placed: PlacedLine; layer: LineLayer }) {
	const line = () => props.placed.box.line;
	const marked = () => line().segments.filter((segment) => segment.look.background !== null);
	return (
		<div
			class="line-view"
			style={{
				left: points(props.placed.left),
				top: points(props.placed.top),
				height: points(line().height),
			}}
		>
			<Show when={props.placed.box.frame}>
				{(frame) => <ParagraphFrameView frame={frame()} height={line().height} />}
			</Show>
			<Index each={marked()}>
				{(segment) => (
					<span
						class="line-view__mark"
						style={{
							left: points(segment().left),
							width: points(segment().width),
							"background-color": segment().look.background ?? undefined,
						}}
					/>
				)}
			</Index>
			<TextBoxes line={line()} />
			<Index each={props.placed.box.bars}>
				{(left) => <span class="line-view__bar" style={{ left: points(left()) }} />}
			</Index>
			<Show when={props.placed.box.label}>
				{(label) => (
					<span class="line-view__row">
						<span class="line-view__strut" style={{ height: points(line().baseline) }} />
						<Show when={label().image} fallback={<LabelView label={label()} />}>
							{(image) => <PictureLabel label={label()} image={image()} />}
						</Show>
					</span>
				)}
			</Show>
			<span class="line-view__row" style={{ left: points(line().left) }}>
				<span class="line-view__strut" style={{ height: points(line().baseline) }} />
				<Index each={line().segments}>{(segment) => <SegmentView segment={segment()} />}</Index>
			</span>
			{props.layer(() => props.placed)}
		</div>
	);
}
