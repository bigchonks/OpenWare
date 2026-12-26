import type { Arguments } from "../../model/command.ts";
import { type ShownSettings, TIGHT_WRAPS } from "../../model/paragraph-settings.ts";
import { t } from "../../text.ts";
import { ListSetting } from "./list-setting.tsx";
import { TickBoxes } from "./tick-boxes.tsx";

interface TabProps {
	readonly settings: ShownSettings;
	/** Whether tight wrap cannot be set. */
	readonly isWrapLocked?: boolean;
	readonly onChange: (changed: Arguments) => void;
}

const PAGINATION = [
	"widowControl",
	"keepWithNext",
	"keepLinesTogether",
	"pageBreakBefore",
] as const;
const EXCEPTIONS = ["suppressLineNumbers", "dontHyphenate"] as const;

type Switch = (typeof PAGINATION)[number] | (typeof EXCEPTIONS)[number];

/** The Line and Page Breaks tab of the Paragraph dialog. */
export function BreaksTab(props: TabProps) {
	const switches = {
		labelOf: (name: Switch) => t(`paragraph.${name}`),
		isOn: (name: Switch) => props.settings[name],
		onChange: (changed: Arguments) => props.onChange(changed),
	};
	return (
		<>
			<TickBoxes {...switches} heading={t("paragraph.pagination")} names={PAGINATION} />
			<TickBoxes {...switches} heading={t("paragraph.exceptions")} names={EXCEPTIONS} />
			<fieldset>
				<legend>{t("paragraph.text-box")}</legend>
				<ListSetting
					label={t("paragraph.tight-wrap")}
					choices={TIGHT_WRAPS}
					chosen={props.settings.tightWrap}
					nameOf={(wrap) => t(`paragraph.wrap-${wrap}`)}
					disabled={props.isWrapLocked ?? false}
					onChoose={(tightWrap) => props.onChange({ tightWrap })}
				/>
			</fieldset>
		</>
	);
}
