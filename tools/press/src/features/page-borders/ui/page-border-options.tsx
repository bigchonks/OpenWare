import { createSignal, For } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import {
	FROM_EDGE,
	MEASURES,
	type Measure,
	type PageBorderSettings,
	usualMargins,
} from "../../../model/page-border-settings.ts";
import { BorderSpaces } from "../../../shared/ui/border-spaces.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { shownPageBorder } from "../state.ts";
import "./page-border-options.css";

const SWITCHES = ["surroundHeader", "surroundFooter", "alwaysInFront", "alignEdges"] as const;

type Options = Pick<
	PageBorderSettings,
	"margins" | "measureFrom" | "surroundHeader" | "surroundFooter" | "alwaysInFront" | "alignEdges"
>;

/** The options of a new page border. */
const USUAL: Options = {
	margins: usualMargins(FROM_EDGE),
	measureFrom: FROM_EDGE,
	surroundHeader: true,
	surroundFooter: true,
	alwaysInFront: true,
	alignEdges: false,
};

/** Asks where page borders stand, and hands that back to Borders and Shading. */
export function PageBorderOptions(props: {
	open: boolean;
	/** What is typed in the Page Border tab. */
	typed: Arguments;
	onType: (typed: Arguments) => void;
	onClose: () => void;
}) {
	const [options, setOptions] = createSignal(USUAL);
	const change = (changed: Partial<Options>) => setOptions({ ...options(), ...changed });
	const open = () => {
		const { margins, measureFrom, ...shown } = shownPageBorder(props.typed);
		const { surroundHeader, surroundFooter, alwaysInFront, alignEdges } = shown;
		setOptions({
			...{ margins, measureFrom },
			...{ surroundHeader, surroundFooter, alwaysInFront, alignEdges },
		});
	};
	const measure = (measureFrom: Measure) =>
		change({ measureFrom, margins: usualMargins(measureFrom) });
	/** Whether a setting is only for borders that are measured from the text, and this one is not. */
	const isIdle = (name: (typeof SWITCHES)[number]) =>
		name !== "alwaysInFront" && options().measureFrom === FROM_EDGE;
	return (
		<SettingDialog
			open={props.open}
			title={t("borders.from-text-title")}
			onOpen={open}
			onAccept={() => props.onType({ ...props.typed, ...options() })}
			onClose={props.onClose}
		>
			<fieldset class="page-border-options" aria-label={t("page-borders.options")}>
				<BorderSpaces
					heading={t("page-borders.margin")}
					spaces={options().margins}
					onChange={(margins) => change({ margins })}
				/>
				<ListSetting
					label={t("page-borders.measure-from")}
					choices={MEASURES}
					chosen={options().measureFrom}
					nameOf={(each) => t(`page-borders.measure-${each}`)}
					onChoose={measure}
				/>
				<For each={SWITCHES}>
					{(name) => (
						<TickBox
							label={t(`page-borders.${name}`)}
							checked={options()[name]}
							disabled={isIdle(name)}
							onChange={(checked) => change({ [name]: checked })}
						/>
					)}
				</For>
			</fieldset>
		</SettingDialog>
	);
}
