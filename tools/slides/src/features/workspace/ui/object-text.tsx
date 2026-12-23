import { For, type JSX } from "solid-js";
import { requestFont } from "../../../model/request-font.ts";
import type { DrawnParagraph, DrawnText } from "../../../model/text.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { paragraphStyle } from "../logic/paragraph-style.ts";
import { runStyle } from "../logic/run-style.ts";
import "./object-text.css";

type Run = DrawnParagraph["runs"][number];

/** Where the text sits between the object's top and bottom edges. */
const ANCHORS: Readonly<Record<string, string>> = { t: "start", ctr: "center", b: "end" };

/** A run of text; a line break draws as the line feed that CSS breaks the line at. */
function TextRun(props: { run: Run; scale: number }) {
	requestFont(fontFamily(props.run.font), props.run);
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
	/** Whether it is drawn upside down, as in an object flipped top to bottom. */
	isUpsideDown: boolean;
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
			"--anchor": ANCHORS[props.text.anchor] ?? "start",
		};
	};
	const promptStyle = (paragraph: DrawnParagraph) => {
		requestFont(fontFamily(paragraph.end.font), paragraph.end);
		return runStyle(paragraph.end, props.text.scale);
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
