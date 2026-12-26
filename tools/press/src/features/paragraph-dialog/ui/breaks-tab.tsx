import { For } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { type ShownSettings, TIGHT_WRAPS } from "../../../model/paragraph-settings.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { lockedSettings } from "../state.ts";

interface TabProps {
	readonly settings: ShownSettings;
	readonly onChange: (changed: Arguments) => void;
}

const PAGINATION = [
	"widowControl",
	"keepWithNext",
	"keepLinesTogether",
	"pageBreakBefore",
] as const;
const EXCEPTIONS = ["suppressLineNumbers", "dontHyphenate"] as const;

/** Settings that are on or off, under a heading. */
function Switches(
	props: TabProps & {
		readonly heading: string;
		readonly names: readonly ((typeof PAGINATION)[number] | (typeof EXCEPTIONS)[number])[];
	},
) {
	return (
		<fieldset>
			<legend>{props.heading}</legend>
			<For each={props.names}>
				{(name) => (
					<TickBox
						label={t(`paragraph.${name}`)}
						checked={props.settings[name]}
						onChange={(checked) => props.onChange({ [name]: checked })}
					/>
				)}
			</For>
		</fieldset>
	);
}

/** The Line and Page Breaks tab of the Paragraph dialog. */
export function BreaksTab(props: TabProps) {
	return (
		<>
			<Switches {...props} heading={t("paragraph.pagination")} names={PAGINATION} />
			<Switches {...props} heading={t("paragraph.exceptions")} names={EXCEPTIONS} />
			<fieldset>
				<legend>{t("paragraph.text-box")}</legend>
				<ListSetting
					label={t("paragraph.tight-wrap")}
					choices={TIGHT_WRAPS}
					chosen={props.settings.tightWrap}
					nameOf={(wrap) => t(`paragraph.wrap-${wrap}`)}
					disabled={lockedSettings().tightWrap}
					onChoose={(tightWrap) => props.onChange({ tightWrap })}
				/>
			</fieldset>
		</>
	);
}
