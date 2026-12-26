import { ChevronDown, ChevronRight } from "lucide-solid";
import { type JSX, Show } from "solid-js";
import { isSectionOpen, type PaneSectionName, toggleSection } from "../../model/task-pane.ts";
import "./pane-section.css";

/** A section of the Format Shape pane, whose title opens and closes it. One that is disabled stays closed. */
export function PaneSection(props: {
	name: PaneSectionName;
	title: string;
	disabled?: boolean;
	/** What it is to assistive technologies in place of a region: a group of settings. */
	isGroup?: boolean;
	children?: JSX.Element;
}) {
	const isOpen = () => !props.disabled && isSectionOpen(props.name);
	const id = () => `${props.name}-section`;
	return (
		<section
			class="pane-section"
			role={props.isGroup ? "group" : undefined}
			aria-labelledby={`${id()}-title`}
		>
			<h3 class="pane-section__title">
				<button
					type="button"
					id={`${id()}-title`}
					class="quiet pane-section__toggle"
					aria-expanded={isOpen()}
					aria-controls={id()}
					disabled={props.disabled}
					onClick={() => toggleSection(props.name)}
				>
					<Show
						when={isOpen()}
						fallback={<ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />}
					>
						<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
					</Show>
					{props.title}
				</button>
			</h3>
			<div id={id()} class="pane-section__content" hidden={!isOpen()}>
				{props.children}
			</div>
		</section>
	);
}
