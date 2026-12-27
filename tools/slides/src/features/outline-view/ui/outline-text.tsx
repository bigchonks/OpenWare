import { For, type JSX, Show } from "solid-js";
import { currentPosition } from "../../../model/document.ts";
import { editedObject } from "../../../model/object-selection.ts";
import type { TextObject } from "../../../model/outline-cursor.ts";
import { linesOfText } from "../../../model/outline-lines.ts";
import { t } from "../../../text.ts";
import "./outline-text.css";

/** A paragraph of a text, indented by its level. One that ends in a line without characters gets a break, so that the text cursor has a place there. */
function OutlineLine(props: { text: string; level: number }) {
	const endsInEmptyLine = () => props.text === "" || props.text.endsWith("\v");
	return (
		<p class="outline-text__line" style={{ "--level": props.level }}>
			{props.text.replaceAll("\v", "\n")}
			<Show when={endsInEmptyLine()}>
				<br />
			</Show>
		</p>
	);
}

/** A slide's title, or a text below it, to read and type in. The Outline reads from its data attributes what it is the text of. */
export function OutlineText(props: { object: TextObject; position: number; isTitle: boolean }) {
	const isEdited = () =>
		currentPosition() === props.position && editedObject()?.source === props.object.source;
	const label = () => {
		const number = props.position;
		return props.isTitle
			? t("outline-view.title-of", { number })
			: t("outline-view.body-of", { number });
	};
	const editing = (): JSX.HTMLAttributes<HTMLDivElement> => ({
		contenteditable: "true",
		// Tab demotes in the text, so the keyboard goes in from the slide's button instead.
		tabindex: -1,
		role: "textbox",
		"aria-multiline": "true",
		"aria-label": label(),
	});
	return (
		<div
			class="outline-text"
			classList={{
				"outline-text--title": props.isTitle,
				"outline-text--body": !props.isTitle,
			}}
			{...editing()}
			data-slide={props.position}
			data-object={props.object.name}
			data-edited={isEdited() ? "" : undefined}
		>
			<For each={linesOfText(props.object.text)}>
				{(line) => <OutlineLine text={line.text} level={line.level} />}
			</For>
		</div>
	);
}
