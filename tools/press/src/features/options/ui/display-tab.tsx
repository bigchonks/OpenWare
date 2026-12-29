import type { SwitchName } from "../../../model/options.ts";
import { t } from "../../../text.ts";
import { OptionGroup, type OptionProps } from "./option-group.tsx";

const PAGE: readonly SwitchName[] = ["showWhiteSpace", "showHighlight"];

const MARKS: readonly SwitchName[] = [
	"showTabs",
	"showSpaces",
	"showParagraphMarks",
	"showHiddenText",
	"showOptionalHyphens",
	"showObjectAnchors",
];

const EXPORTING: readonly SwitchName[] = [
	"exportDrawings",
	"exportBackground",
	"exportHiddenText",
	"exportUpdateFields",
];

/** What the pages show, on the screen and printed. */
export function DisplayTab(props: OptionProps) {
	return (
		<>
			<OptionGroup {...props} heading={t("options.page")} switches={PAGE} />
			<OptionGroup {...props} heading={t("options.marks")} switches={MARKS} />
			<OptionGroup {...props} heading={t("options.exporting")} switches={EXPORTING} />
		</>
	);
}
