import { ChevronDown, ChevronRight } from "lucide-solid";
import { createComputed, createSignal, type JSX, Show } from "solid-js";
import { paneSection } from "../../model/task-pane.ts";
import "./pane-section.css";

/** A section of the Format Shape pane, whose title opens and closes it. It is open once the pane is opened at it. */
export function PaneSection(props: {
	name: ReturnType<typeof paneSection>;
	title: string;
	children: JSX.Element;
}) {
	const [isOpen, setOpen] = createSignal(false);
	const id = () => `${props.name}-section`;
	// Before effects run, as those of the section's settings move the focus into it.
	createComputed(() => {
		if (paneSection() === props.name) setOpen(true);
	});
	return (
		<section class="pane-section" aria-labelledby={`${id()}-title`}>
			<h3 class="pane-section__title">
				<button
					type="button"
					id={`${id()}-title`}
					class="quiet pane-section__toggle"
					aria-expanded={isOpen()}
					aria-controls={id()}
					onClick={() => setOpen((open) => !open)}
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
