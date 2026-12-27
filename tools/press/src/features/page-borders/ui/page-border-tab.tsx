import { Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import {
	APPLIED_TO,
	ART_CHOICES,
	drawnPageSides,
	NO_ART,
	type PageBorderSettings,
	USUAL_ART_WIDTH,
	USUAL_LINE_WIDTH,
} from "../../../model/page-border-settings.ts";
import { MOST_ART_WIDTH, PAGE_SIDES, type PageSide } from "../../../model/page-borders.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { BorderForm } from "../../../shared/ui/border-form.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { LineWidth } from "../../../shared/ui/line-width.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";
import { shownPageBorder } from "../state.ts";
import { PagePreview } from "./page-preview.tsx";
import "./page-border-tab.css";

type Changed = Partial<PageBorderSettings>;

/** The Page Border tab: the border round the pages, how that looks, and which pages have it. `typed` holds the settings changed. */
export function PageBorderTab(props: {
	typed: Arguments;
	onType: (typed: Arguments) => void;
	/** Opens the dialog for where the border stands. */
	onOptions: () => void;
}) {
	const settings = typedSettings(shownPageBorder, () => props.typed);
	const change = (changed: Changed) => props.onType({ ...props.typed, ...changed });
	const isLine = () => settings().art === NO_ART;
	const drawn = () => drawnPageSides(settings());
	const toggle = (side: PageSide) => {
		const sides = PAGE_SIDES.filter((each) => drawn().includes(each) !== (each === side));
		change({ setting: "Custom", sides });
	};
	const chooseArt = (art: PageBorderSettings["art"]) =>
		change({ art, width: art === NO_ART ? USUAL_LINE_WIDTH : USUAL_ART_WIDTH });
	/** Takes a change of the line, which takes the place of an art once its style is chosen. */
	const changeLine = (changed: Changed) => {
		if (changed.style !== undefined && !isLine()) chooseArt(NO_ART);
		change(changed);
	};
	return (
		<div class="page-border-tab">
			<BorderForm
				settings={{ ...settings(), style: isLine() ? settings().style : null }}
				sides={PAGE_SIDES}
				drawn={drawn()}
				fields={
					<>
						<Show
							when={isLine()}
							fallback={
								<LengthField
									label={t("borders.width")}
									unit="pt"
									value={settings().width}
									range={[1, MOST_ART_WIDTH]}
									step={1}
									onType={(width) => change({ width })}
								/>
							}
						>
							<LineWidth width={settings().width} onChoose={(width) => change({ width })} />
						</Show>
						<ListSetting
							label={t("page-borders.art")}
							choices={ART_CHOICES}
							chosen={settings().art}
							nameOf={(art) => t(`page-borders.art-${art}`)}
							onChoose={chooseArt}
						/>
					</>
				}
				preview={<PagePreview settings={settings()} onPress={toggle} />}
				hasOptions={true}
				onChange={changeLine}
				onToggle={toggle}
				onOptions={props.onOptions}
			/>
			<ListSetting
				label={t("borders.apply-to")}
				choices={APPLIED_TO}
				chosen={settings().applyTo}
				nameOf={(applyTo) => t(`page-borders.apply-${applyTo}`)}
				onChoose={(applyTo) => change({ applyTo })}
			/>
		</div>
	);
}
