import { For, type JSX, Show } from "solid-js";
import { letterStretches, offsetShare } from "../../../model/letter-sizes.ts";
import { linkKey } from "../../../model/read-link.ts";
import { requestFont } from "../../../model/request-font.ts";
import type { DrawnParagraph, DrawnText } from "../../../model/text.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { labelStyle } from "../logic/label-style.ts";
import { linkMark } from "../logic/link-mark.ts";
import { paragraphStyle } from "../logic/paragraph-style.ts";
import { runLayers } from "../logic/run-layers.ts";
import { imageUrl } from "../state.ts";
import "./object-text.css";

type Run = DrawnParagraph["runs"][number];

/** Where the text sits between the object's top and bottom edges. */
const ANCHORS: Readonly<Record<string, string>> = { t: "start", ctr: "center", b: "end" };

/** The styles of the elements that text of a format is drawn in. */
function layersOf(format: DrawnParagraph["end"], scale: number) {
	return runLayers(format, { scale, raisedScale: scale * offsetShare(format.offset) });
}

/** The letters of a run, with small capitals smaller than the others. A line break draws as the line feed that CSS breaks the line at. */
function Letters(props: { run: Run }) {
	const text = () => props.run.text.replaceAll("\v", "\n");
	return (
		<Show when={props.run.caps === "small"} fallback={text()}>
			<For each={letterStretches(text(), "small")}>
				{(stretch) => (
					<Show when={stretch.share !== 1} fallback={stretch.text}>
						<span style={{ "font-size": `${stretch.share}em` }}>{stretch.text}</span>
					</Show>
				)}
			</For>
		</Show>
	);
}

/** The elements of a run inside each other, one for each of its styles, around its letters. */
function RunLayer(props: {
	run: Run;
	styles: readonly JSX.CSSProperties[];
	/** The run's link, for the outermost element. */
	link?: Run["link"];
}) {
	return (
		<span style={props.styles[0]} {...linkMark(props.link ?? null, linkKey)}>
			<Show when={props.styles.length > 1} fallback={<Letters run={props.run} />}>
				<RunLayer run={props.run} styles={props.styles.slice(1)} />
			</Show>
		</span>
	);
}

/** A run of text. */
function TextRun(props: { run: Run; scale: number }) {
	requestFont(fontFamily(props.run.font), props.run);
	return (
		<RunLayer run={props.run} styles={layersOf(props.run, props.scale)} link={props.run.link} />
	);
}

/** The bullet or number before a paragraph, which an empty one does not show. Typing never changes it. */
function ParagraphLabel(props: { paragraph: DrawnParagraph; scale: number; isEdited: boolean }) {
	const { bullet, label, runs } = props.paragraph;
	const [first] = runs;
	if (first === undefined || (label === "" && bullet.image === null)) return null;
	requestFont(fontFamily(bullet.font ?? first.font));
	const url = bullet.image === null ? undefined : imageUrl(bullet.image);
	return (
		<span
			class="object-text__label"
			classList={{ "object-text__label--picture": bullet.image !== null }}
			contenteditable={props.isEdited ? "false" : undefined}
			aria-hidden="true"
			data-label={label}
			style={labelStyle(bullet, first, props.scale, url)}
		/>
	);
}

/** Whether a paragraph needs a line drawn for the text cursor after its last character. */
function endsInEmptyLine({ runs }: DrawnParagraph): boolean {
	return runs.length === 0 || (runs.at(-1)?.text.endsWith("\v") ?? false);
}

/**
 * An object's text, laid out in its frame. `prompt` shows in its place while it is empty, and is no
 * part of the text. With `label` it is a text box of that name, which takes typing while it is edited.
 */
export function ObjectText(props: {
	text: DrawnText;
	prompt: string | undefined;
	label: string | undefined;
	isEdited: boolean;
	/** Whether it is drawn upside down, as in an object flipped top to bottom. */
	isUpsideDown: boolean;
	/** How opaque each paragraph is drawn, from 0 to 1; left out, all are fully shown. */
	opacities?: readonly number[] | undefined;
}) {
	const editing = (): JSX.HTMLAttributes<HTMLDivElement> => {
		if (props.label === undefined) return {};
		return {
			contenteditable: props.isEdited ? "true" : undefined,
			role: "textbox",
			"aria-multiline": "true",
			"aria-label": props.label,
		};
	};
	const layout = (): JSX.CSSProperties => {
		const { left, right, top, bottom } = props.text.margins;
		return {
			padding: `${top}px ${right}px ${bottom}px ${left}px`,
			"--anchor": ANCHORS[props.text.anchor] ?? "start",
		};
	};
	const promptStyle = (paragraph: DrawnParagraph) => {
		requestFont(fontFamily(paragraph.end.font), paragraph.end);
		return layersOf(paragraph.end, props.text.scale)[0];
	};
	return (
		<div
			class="object-text"
			classList={{
				"object-text--unwrapped": !props.text.wraps,
				"object-text--centred": props.text.isCentred,
				"object-text--upside-down": props.isUpsideDown,
			}}
			data-direction={props.text.direction}
			style={layout()}
			{...editing()}
		>
			<For each={props.text.paragraphs}>
				{(paragraph, index) => (
					<p
						style={{
							...paragraphStyle(paragraph, props.text.scale, index() === 0),
							opacity: props.opacities?.[index()],
						}}
					>
						<ParagraphLabel
							paragraph={paragraph}
							scale={props.text.scale}
							isEdited={props.isEdited}
						/>
						<For each={paragraph.runs}>
							{(run) => <TextRun run={run} scale={props.text.scale} />}
						</For>
						{props.prompt !== undefined && index() === 0 && (
							<span
								class="object-text__prompt"
								data-prompt={props.prompt}
								style={promptStyle(paragraph)}
							/>
						)}
						{endsInEmptyLine(paragraph) && <br />}
					</p>
				)}
			</For>
		</div>
	);
}
