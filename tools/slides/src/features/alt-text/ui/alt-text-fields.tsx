import { createUniqueId, onMount, Show } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { t } from "../../../text.ts";
import { selectedDescription } from "../state.ts";
import "./alt-text-fields.css";

/** The description of the selected object, and whether it is decorative. `takesFocus` puts the focus in the box as it opens. */
export function AltTextFields(props: { session: Session; takesFocus?: boolean }) {
	let box: HTMLTextAreaElement | undefined;
	const hint = createUniqueId();
	const isDecorative = () => selectedDescription()?.isDecorative ?? false;
	const isDisabled = () => selectedDescription() === null || isDecorative();
	onMount(() => {
		if (props.takesFocus) box?.focus({ preventScroll: true });
	});
	return (
		<div class="alt-text">
			<p id={hint} class="alt-text__hint">
				<Show when={selectedDescription() !== null} fallback={t("alt-text.select-one")}>
					{t("alt-text.hint")}
				</Show>
			</p>
			<textarea
				ref={box}
				class="alt-text__box"
				rows={5}
				aria-label={t("object.alt-text")}
				aria-describedby={hint}
				value={selectedDescription()?.text ?? ""}
				disabled={isDisabled()}
				onInput={(event) =>
					runCommand(props.session, "object.alt-text", { text: event.currentTarget.value })
				}
			/>
			<CheckField
				label={t("alt-text.decorative")}
				checked={isDecorative()}
				disabled={selectedDescription() === null}
				onChange={(on) => runCommand(props.session, "object.decorative", { on })}
			/>
		</div>
	);
}
