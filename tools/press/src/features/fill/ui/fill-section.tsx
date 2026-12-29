import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, Show } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SliderField } from "../../../shared/ui/slider-field.tsx";
import { t } from "../../../text.ts";
import { clearShapes, fillShapes, sharedFill, TRANSPARENCIES } from "../state.ts";
import "./fill-section.css";

const KINDS = ["none", "solid", "gradient", "picture", "pattern"] as const;

/** The fills that Press shows and cannot make yet. */
const UNAVAILABLE = ["gradient", "picture", "pattern"] as const;

/** The Fill section of the Format Shape pane, which follows the selection and changes it at once. */
export function FillSection(props: { session: HeadlessSession; state: CommandState }) {
	const shared = createMemo(sharedFill);
	const isLocked = () => props.state.disabled.includes("shape.fill");
	const chooseKind = (kind: (typeof KINDS)[number]) => {
		if (kind === "none") clearShapes(props.session);
		else fillShapes(props.session, {});
	};
	/** Fills in another colour, as transparent as before. */
	const chooseColour = (colour: string) => {
		fillShapes(props.session, { colour, transparency: shared()?.transparency ?? 0 });
	};
	return (
		<Show when={shared()}>
			{(shown) => (
				<>
					<h3>{t("fill.page")}</h3>
					<fieldset class="fill-section">
						<legend>{t("fill.title")}</legend>
						<RadioChoices
							label={t("fill.title")}
							choices={KINDS.map((kind) => [kind, t(`fill.kind-${kind}`)] as const)}
							chosen={shown().kind ?? ""}
							unavailable={UNAVAILABLE}
							disabled={isLocked()}
							onChoose={chooseKind}
						/>
						<Show when={shown().kind === "solid"}>
							<ColourField
								label={t("fill.colour")}
								colour={shown().colour}
								disabled={isLocked()}
								onChoose={chooseColour}
							/>
							<SliderField
								label={t("colours.transparency")}
								range={TRANSPARENCIES}
								unit={t("colours.percent")}
								value={shown().transparency}
								disabled={isLocked()}
								onChange={(transparency) => fillShapes(props.session, { transparency })}
							/>
						</Show>
					</fieldset>
				</>
			)}
		</Show>
	);
}
