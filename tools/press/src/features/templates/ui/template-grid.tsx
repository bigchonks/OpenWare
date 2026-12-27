import { createResource, For, onMount, Show } from "solid-js";
import {
	documentTemplate,
	TEMPLATE_NAMES,
	type TemplateName,
} from "../../../model/document-templates.ts";
import { moveInRows } from "../../../shared/move-in-rows.ts";
import { SheetMarks } from "../../../shared/ui/sheet-marks.tsx";
import { t } from "../../../text.ts";
import { templatePage } from "../state.ts";
import "./template-grid.css";

/** The first page of a template, blank until it is laid out. */
function FirstPage(props: { template: TemplateName }) {
	const [page] = createResource(() => props.template, templatePage);
	return (
		<span class="template-grid__page" aria-hidden="true">
			<Show when={page()}>
				{(drawn) => (
					<svg
						class="template-grid__sheet"
						viewBox={`0 0 ${drawn().width} ${drawn().height}`}
						aria-hidden="true"
					>
						<SheetMarks marks={drawn().marks} />
					</svg>
				)}
			</Show>
		</span>
	);
}

/** The built-in templates to choose one of, which the arrow keys go through. Enter or a double-click takes the chosen one. */
export function TemplateGrid(props: {
	chosen: TemplateName;
	onChoose: (template: TemplateName) => void;
	onAccept: () => void;
}) {
	let grid: HTMLDivElement | undefined;
	const options = () => [...(grid?.querySelectorAll<HTMLElement>("[role='option']") ?? [])];
	// The dialog takes the focus only once it shows, as a microtask finds it.
	onMount(() => queueMicrotask(() => options()[0]?.focus()));
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Enter") props.onAccept();
		else if (!moveInRows(options(), event.key)) return;
		event.preventDefault();
	};
	return (
		<div
			ref={grid}
			class="template-grid"
			role="listbox"
			tabindex={-1}
			aria-label={t("templates.list")}
			onKeyDown={onKeyDown}
		>
			<For each={TEMPLATE_NAMES}>
				{(template) => (
					<div
						role="option"
						class="template-grid__template"
						tabIndex={props.chosen === template ? 0 : -1}
						aria-selected={props.chosen === template}
						onFocus={() => props.onChoose(template)}
						onDblClick={() => props.onAccept()}
					>
						<FirstPage template={template} />
						<span>{documentTemplate(template).name()}</span>
					</div>
				)}
			</For>
		</div>
	);
}
