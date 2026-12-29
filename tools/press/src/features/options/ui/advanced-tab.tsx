import type { SwitchName } from "../../../model/options.ts";
import { t } from "../../../text.ts";
import { OptionGroup, type OptionProps } from "./option-group.tsx";

const EDITING: readonly SwitchName[] = [
	"typingReplaces",
	"selectWholeWord",
	"smartParagraph",
	"dragAndDrop",
	"ctrlClickLinks",
	"overtype",
	"insertKeyOvertype",
	"clickAndType",
	"normalForLists",
];

const PASTE_LISTS = [
	"pasteWithin",
	"pasteBetween",
	"pasteConflict",
	"pasteOther",
	"pastePictures",
] as const;

const PASTE_SWITCHES: readonly SwitchName[] = [
	"pasteKeepLists",
	"insertKeyPaste",
	"pasteButton",
	"smartCutPaste",
];

/** How text is edited and pasted, what is shown in it, and the units of lengths. */
export function AdvancedTab(props: OptionProps) {
	return (
		<>
			<OptionGroup {...props} heading={t("options.editing")} switches={EDITING} />
			<OptionGroup
				{...props}
				heading={t("options.pasting")}
				lists={PASTE_LISTS}
				switches={PASTE_SWITCHES}
			/>
			<OptionGroup
				{...props}
				heading={t("options.content")}
				lists={["fieldShading"]}
				switches={["showBookmarks"]}
			/>
			<OptionGroup {...props} heading={t("options.measurements")} lists={["unit"]} />
		</>
	);
}
