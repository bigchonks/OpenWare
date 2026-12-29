import type { SwitchName } from "../../../model/options.ts";
import { t } from "../../../text.ts";
import { OptionGroup, type OptionProps } from "./option-group.tsx";

const CHECKING: readonly SwitchName[] = [
	"checkSpelling",
	"ignoreUppercase",
	"ignoreNumbers",
	"ignoreAddresses",
	"flagRepeated",
	"mainDictionaryOnly",
];

/** How spelling is checked, in every document and in this one. */
export function ProofingTab(props: OptionProps) {
	return (
		<>
			<OptionGroup {...props} heading={t("options.spelling")} switches={CHECKING} />
			<OptionGroup {...props} heading={t("options.exceptions")} switches={["hideSpellingErrors"]} />
		</>
	);
}
