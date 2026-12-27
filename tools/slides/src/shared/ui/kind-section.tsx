import { type ComponentProps, createEffect, For, type JSX } from "solid-js";
import { t } from "../../text.ts";
import { PaneSection } from "./pane-section.tsx";
import "./kind-section.css";

/** A kind of fill or line. One without a command cannot be chosen. */
interface Kind {
	readonly kind: string;
	readonly label: Parameters<typeof t>[0];
	readonly command?: string;
}

/** A section of a task pane that starts with a choice of kinds, such as No fill and Solid fill. The settings of the kind chosen are its children. */
export function KindSection(props: {
	name: ComponentProps<typeof PaneSection>["name"];
	title: string;
	kinds: readonly Kind[];
	/** The kind the selected objects share, or undefined where they differ. */
	shown: string | undefined;
	disabled: boolean;
	/** Whether the pane was opened at this section, which then takes the focus. */
	isAskedFor?: boolean;
	/** Takes the command of the kind chosen, and that kind. */
	onChoose: (command: string, kind: string) => void;
	children: JSX.Element;
}) {
	let kinds: HTMLFieldSetElement | undefined;
	createEffect(() => {
		if (!props.isAskedFor) return;
		const chosen = kinds?.querySelector<HTMLInputElement>("input:checked:enabled");
		(chosen ?? kinds?.querySelector<HTMLInputElement>("input:enabled"))?.focus();
	});
	return (
		<PaneSection name={props.name} title={props.title}>
			<fieldset
				ref={kinds}
				class="kind-section__kinds"
				aria-label={props.title}
				disabled={props.disabled}
			>
				<For each={props.kinds}>
					{({ kind, label, command }) => (
						<label class="kind-section__kind">
							<input
								type="radio"
								name={`${props.name}-kind`}
								checked={props.shown === kind}
								disabled={command === undefined}
								onChange={() => command !== undefined && props.onChoose(command, kind)}
							/>
							{t(label)}
						</label>
					)}
				</For>
			</fieldset>
			{props.children}
		</PaneSection>
	);
}
