import { createEffect } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { paneSection } from "../../../model/task-pane.ts";
import { turningObjects } from "../../../model/turn-objects.ts";
import { commonValue } from "../../../shared/common-value.ts";
import { t } from "../../../text.ts";
import "./size-section.css";

/** The rotation the selected objects share, with two decimals at most, or blank where they differ. */
function rotationShown(): string {
	const rotation = commonValue(turningObjects().map((object) => object.rotation));
	return rotation === undefined ? "" : String(Math.round(rotation * 100) / 100);
}

/** The Format Shape pane's Size section: how far the selected objects are turned. */
export function SizeSection(props: { session: Session }) {
	let input: HTMLInputElement | undefined;
	const showRotation = () => {
		if (input !== undefined) input.value = rotationShown();
	};
	const commit = (degrees: number) => {
		if (Number.isNaN(degrees)) showRotation();
		else runCommand(props.session, "object.size", { rotation: degrees });
	};
	// Anew after every change to the objects, as -45 typed for 315 is to read 315 again.
	createEffect(showRotation);
	createEffect(() => {
		if (paneSection() === "size") input?.focus();
	});
	return (
		<section class="size-section" aria-labelledby="size-section-title">
			<h3 id="size-section-title">{t("format-shape.size")}</h3>
			<label class="size-section__field">
				{t("format-shape.rotation")}
				<input
					ref={input}
					type="number"
					step="1"
					disabled={turningObjects().length === 0}
					onChange={(event) => commit(event.currentTarget.valueAsNumber)}
				/>
				<span aria-hidden="true">°</span>
			</label>
		</section>
	);
}
