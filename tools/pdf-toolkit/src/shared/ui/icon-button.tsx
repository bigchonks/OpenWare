import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import type { JSX } from "solid-js";
import { createUniqueId } from "solid-js";
import { t } from "../../text.ts";
import "./icon-button.css";

/** A square toolbar button showing only an icon, with a tooltip giving its name and shortcut. It
 * runs `command` through `session` and is disabled while the command is. */
export function IconButton(props: {
	label: string;
	shortcut?: string;
	session: HeadlessSession<PdfState>;
	command: string;
	children: JSX.Element;
}) {
	const tipId = createUniqueId();
	const tip = () =>
		props.shortcut ? t("button.tip", { name: props.label, shortcut: props.shortcut }) : props.label;
	return (
		<span class="icon-button">
			<button
				type="button"
				class="icon-button__control"
				aria-label={props.label}
				aria-describedby={tipId}
				disabled={props.session.state().disabled.includes(props.command)}
				onClick={() => void props.session.run(props.command)}
			>
				{props.children}
			</button>
			<span id={tipId} role="tooltip" class="icon-button__tooltip">
				{tip()}
			</span>
		</span>
	);
}
