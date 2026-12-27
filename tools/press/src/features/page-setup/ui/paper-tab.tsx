import { PAPER_SIZES } from "../../../model/page-settings.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";
import { PageLengthField, type PageTabProps } from "./page-length-field.tsx";

/** The paper that the pages are printed on. */
export function PaperTab(props: PageTabProps) {
	return (
		<div class="page-setup__row">
			<ListSetting
				label={t("page-setup.paper-size")}
				choices={PAPER_SIZES}
				chosen={props.look.paperSize}
				nameOf={(size) =>
					size === "Custom size" ? t("page-setup.custom-size") : t(`size.${size}`)
				}
				onChoose={(paperSize) => props.onChange({ paperSize })}
			/>
			<PageLengthField {...props} name="width" />
			<PageLengthField {...props} name="height" />
		</div>
	);
}
