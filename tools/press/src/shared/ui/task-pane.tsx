import { X } from "lucide-solid";
import { createUniqueId, type JSX } from "solid-js";
import { closeCoveringPane } from "../../model/covering-pane.ts";
import { focusDocument } from "../focus-document.ts";
import { IconButton } from "./icon-button.tsx";
import "./task-pane.css";

/** A task pane of the side panel under its title. Escape goes back to the document, and Close shuts the pane first. */
export function TaskPane(props: {
	/** The class for what it has of its own. */
	class: string;
	title: string;
	/** What its Close button reads. */
	closeName: string;
	/** Takes the pane once it is made, which can then be given the focus. */
	onReady?: (pane: HTMLElement) => void;
	onClose: () => void;
	children: JSX.Element;
}) {
	const id = createUniqueId();
	const close = () => {
		props.onClose();
		focusDocument();
	};
	closeCoveringPane(close);
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.preventDefault();
		focusDocument();
	};
	return (
		<section
			ref={(pane) => props.onReady?.(pane)}
			class={`task-pane side-panel--closable ${props.class}`}
			tabIndex={props.onReady === undefined ? undefined : -1}
			aria-labelledby={`${id}-title`}
			onKeyDown={onKeyDown}
		>
			<div class="panel-header">
				<h2 id={`${id}-title`}>{props.title}</h2>
				<IconButton
					name={props.closeName}
					action={{ label: props.closeName, run: close }}
					icon={X}
				/>
			</div>
			{props.children}
		</section>
	);
}
