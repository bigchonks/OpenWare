import { loadFont } from "@openware/typesetting";
import { For, type JSX } from "solid-js";
import type { DrawnParagraph, DrawnText } from "../../../model/text.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { paragraphStyle } from "../logic/paragraph-style.ts";
import { runStyle } from "../logic/run-style.ts";
import "./object-text.css";

type Run = DrawnParagraph["runs"][number];

/** The fonts asked for so far, by family and style. */
const asked = new Set<string>();

/** Loads the font a run is drawn in, once; the browser draws the text again when it arrives. */
function requestFont({ font, bold, italic }: Pick<Run, "font" | "bold" | "italic">): void {
	const family = fontFamily(font);
	const key = `${family} ${bold} ${italic}`;
	if (asked.has(key)) return;
	asked.add(key);
	loadFont(family, { bold, italic })
		.then((bytes) => {
			const descriptors = {
				weight: bold ? "bold" : "normal",
				style: italic ? "italic" : "normal",
			};
			document.fonts.add(new FontFace(family, bytes, descriptors));
		})
		.catch(() => asked.delete(key));
}

/** Where the text sits between the object's top and bottom edges. */
const ANCHORS: Readonly<Record<string, string>> = { t: "start", ctr: "center", b: "end" };

/** A run of text; a line break draws as the line feed that CSS breaks the line at. */
function TextRun(props: { run: Run; scale: number }) {
	requestFont(props.run);
	return (
		<span style={runStyle(props.run, props.scale)}>{props.run.text.replaceAll("\v", "\n")}</span>
	);
}

/** Whether a paragraph needs a line drawn for the text cursor after its last character. */
function endsInEmptyLine({ runs }: DrawnParagraph): boolean {
	return runs.length === 0 || (runs.at(-1)?.text.endsWith("\v") ?? false);
}

/**
 * An object's text, laid out in its frame. `prompt` shows in its place while it is empty, and is no
 * part of the text. While the text is edited it takes typing, named `editedName` after its object.
 */
export function ObjectText(props: {
	text: DrawnText;
	prompt: string | undefined;
	editedName: string | undefined;
}) {
	const editing = (): JSX.HTMLAttributes<HTMLDivElement> => {
		if (props.editedName === undefined) return {};
		return {
			contenteditable: "true",
			role: "textbox",
			"aria-multiline": "true",
			"aria-label": props.editedName,
		};
	};
	const layout = (): JSX.CSSProperties => {
		const { left, right, top, bottom } = props.text.margins;
		return {
			padding: `${top}px ${right}px ${bottom}px ${left}px`,
			"justify-content": ANCHORS[props.text.anchor] ?? "start",
		};
	};
	const promptStyle = (paragraph: DrawnParagraph) => {
		requestFont(paragraph.end);
		return runStyle(paragraph.end, props.text.scale);
	};
	return (
		<div
			class="object-text"
			classList={{ "object-text--unwrapped": !props.text.wraps }}
			data-direction={props.text.direction}
			style={layout()}
			{...editing()}
		>
			<For each={props.text.paragraphs}>
				{(paragraph, index) => (
					<p
						data-label={paragraph.runs.length === 0 ? undefined : paragraph.label || undefined}
						style={paragraphStyle(paragraph, props.text.scale, index() === 0)}
					>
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
