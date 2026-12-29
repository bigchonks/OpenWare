import { createUniqueId, For, Match, Switch } from "solid-js";
import { createPictureUrl } from "../../model/adjusted-url.ts";
import type { Paint } from "../../model/pdf-canvas.ts";
import type { Mark } from "../../model/sketch.ts";
import { featureSettings } from "../feature-settings.ts";
import { PathGradients } from "./path-gradients.tsx";
import "./sheet-marks.css";

type MarkOf<Kind extends Mark["kind"]> = Extract<Mark, { kind: Kind }>;

/** A mark where it is of a kind. */
function ofKind<Kind extends Mark["kind"]>(mark: Mark, kind: Kind): MarkOf<Kind> | undefined {
	return mark.kind === kind ? (mark as MarkOf<Kind>) : undefined;
}

/** What paints a fill or a line: its gradient by `id`, its colour or nothing. */
function paintText(paint: Paint | undefined, id: string): string {
	if (paint === undefined) return "none";
	return "hex" in paint ? paint.hex : `url(#${id})`;
}

function opacityOf(paint: Paint | undefined): number {
	return paint !== undefined && "hex" in paint ? 1 - (paint.transparency ?? 0) / 100 : 1;
}

function gradientOf(paint: Paint | undefined) {
	return paint !== undefined && "gradient" in paint ? paint.gradient : undefined;
}

/** A shape or a line, filled and outlined. */
function PathMark(props: { mark: MarkOf<"path"> }) {
	const id = createUniqueId();
	const outline = () => props.mark.outline;
	return (
		<>
			<PathGradients
				id={id}
				fill={gradientOf(props.mark.fill)}
				line={gradientOf(outline()?.paint)}
			/>
			<path
				d={props.mark.path}
				fill-rule="evenodd"
				fill={paintText(props.mark.fill, `${id}-fill`)}
				fill-opacity={opacityOf(props.mark.fill)}
				stroke={paintText(outline()?.paint, `${id}-line`)}
				stroke-opacity={opacityOf(outline()?.paint)}
				stroke-width={outline()?.width}
				stroke-dasharray={outline()?.dashes?.join(" ") || "none"}
			/>
		</>
	);
}

/** The font of the document that characters are drawn with, as CSS properties. */
function fontOf({ face, size, features }: MarkOf<"text">): Record<string, string> {
	return {
		"font-feature-settings": featureSettings(features),
		"font-family": `"${face.family}"`,
		"font-size": `${size}px`,
		"font-weight": face.bold ? "bold" : "normal",
		"font-style": face.italic ? "italic" : "normal",
	};
}

/** Characters of one font, each at its own place. */
function TextMark(props: { mark: MarkOf<"text"> }) {
	const scale = () => props.mark.scale / 100;
	return (
		<text
			class="sheet-marks__text"
			transform={`scale(${scale()} 1)`}
			x={props.mark.lefts.map((left) => left / scale()).join(" ")}
			y={props.mark.baseline}
			fill={props.mark.colour}
			style={fontOf(props.mark)}
		>
			{props.mark.text}
		</text>
	);
}

/** Marks that show only inside an area. */
function WindowMark(props: { mark: MarkOf<"window"> }) {
	const area = () => props.mark.area;
	return (
		<svg
			x={area().left}
			y={area().top}
			width={area().width}
			height={area().height}
			viewBox={`${area().left} ${area().top} ${area().width} ${area().height}`}
			aria-hidden="true"
		>
			<SheetMarks marks={props.mark.marks} />
		</svg>
	);
}

/** Marks that show only inside a path. */
function CutMark(props: { mark: MarkOf<"cut"> }) {
	const id = createUniqueId();
	return (
		<>
			<clipPath id={id}>
				<path d={props.mark.path} clip-rule="evenodd" />
			</clipPath>
			<g clip-path={`url(#${id})`}>
				<SheetMarks marks={props.mark.marks} />
			</g>
		</>
	);
}

function PictureMark(props: { mark: MarkOf<"picture"> }) {
	const url = createPictureUrl(() => props.mark);
	return (
		<image
			href={url()}
			x={props.mark.area.left}
			y={props.mark.area.top}
			width={props.mark.area.width}
			height={props.mark.area.height}
			preserveAspectRatio="none"
		/>
	);
}

/** What is drawn on a sheet, in its order. Stands in an svg whose units are points. */
export function SheetMarks(props: { marks: readonly Mark[] }) {
	return (
		<For each={props.marks}>
			{(mark) => (
				<Switch>
					<Match when={ofKind(mark, "text")}>{(text) => <TextMark mark={text()} />}</Match>
					<Match when={ofKind(mark, "path")}>{(path) => <PathMark mark={path()} />}</Match>
					<Match when={ofKind(mark, "group")}>
						{(group) => (
							<g transform={`matrix(${group().matrix.join(" ")})`}>
								<SheetMarks marks={group().marks} />
							</g>
						)}
					</Match>
					<Match when={ofKind(mark, "faded")}>
						{(faded) => (
							<g opacity={faded().opacity}>
								<SheetMarks marks={faded().marks} />
							</g>
						)}
					</Match>
					<Match when={ofKind(mark, "window")}>{(part) => <WindowMark mark={part()} />}</Match>
					<Match when={ofKind(mark, "cut")}>{(part) => <CutMark mark={part()} />}</Match>
					<Match when={ofKind(mark, "picture")}>
						{(picture) => <PictureMark mark={picture()} />}
					</Match>
				</Switch>
			)}
		</For>
	);
}
