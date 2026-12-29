import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createMemo, type JSX, Show } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import { askedSection, type PictureSection } from "../../../model/picture-pane.ts";
import { DialogMenu } from "../../../shared/ui/dialog-menu.tsx";
import { SliderField } from "../../../shared/ui/slider-field.tsx";
import { t } from "../../../text.ts";
import {
	ADJUSTMENT_RANGES,
	type Adjustment,
	correctionItems,
	recolourItems,
	resetCorrections,
	saturationItems,
	setAdjustment,
	sharedAdjustments,
	temperatureItems,
	transparencyItems,
} from "../state.ts";
import "./adjust-sections.css";

/** A section of the pane, which gets the focus when a menu opens the pane at it. */
function Section(props: { name: PictureSection; title: string; children: JSX.Element }) {
	let section: HTMLFieldSetElement | undefined;
	createEffect(() => {
		if (askedSection()?.name !== props.name) return;
		section?.scrollIntoView({ block: "start" });
		section?.querySelector<HTMLElement>("button:enabled, input:enabled")?.focus();
	});
	return (
		<fieldset ref={section} class="adjust-section">
			<legend>{props.title}</legend>
			{props.children}
		</fieldset>
	);
}

/** The sections of the Format Picture pane that change how the selected pictures look, each value at once. */
export function AdjustSections(props: { session: HeadlessSession; state: CommandState }) {
	const shared = createMemo(sharedAdjustments);
	const isLocked = () => props.state.disabled.includes("picture.corrections");
	const presets = (items: (session: HeadlessSession) => MenuAction[], label: string) => (
		<DialogMenu label={label} actions={items(props.session)} disabled={isLocked()} />
	);
	return (
		<Show when={shared()}>
			{(shown) => {
				const slider = (name: Adjustment, unit: string, step?: number) => (
					<SliderField
						label={t(`picture-adjust.${name}`)}
						range={ADJUSTMENT_RANGES[name]}
						value={shown()[name]}
						unit={unit}
						{...(step === undefined ? {} : { step })}
						disabled={isLocked()}
						onChange={(value) => setAdjustment(props.session, name, value)}
					/>
				);
				const percent = t("picture-adjust.percent");
				return (
					<>
						<Section name="corrections" title={t("picture-adjust.corrections-title")}>
							{presets(correctionItems, t("picture-adjust.presets"))}
							{slider("sharpness", percent)}
							{slider("brightness", percent)}
							{slider("contrast", percent)}
							<button
								type="button"
								disabled={isLocked()}
								onClick={() => resetCorrections(props.session)}
							>
								{t("picture-adjust.reset")}
							</button>
						</Section>
						<Section name="colour" title={t("picture-adjust.colour-title")}>
							{presets(saturationItems, t("picture-adjust.presets"))}
							{slider("saturation", percent)}
							{presets(temperatureItems, t("picture-adjust.presets"))}
							{slider("temperature", t("picture-adjust.kelvin"), 100)}
							{presets(recolourItems, t("picture-adjust.recolour"))}
						</Section>
						<Section name="transparency" title={t("picture-adjust.transparency-title")}>
							{presets(transparencyItems, t("picture-adjust.presets"))}
							{slider("transparency", percent)}
						</Section>
					</>
				);
			}}
		</Show>
	);
}
