import { SECTION_STARTS } from "../../../model/page-settings.ts";
import { VERTICAL_ALIGNMENTS } from "../../../model/sections.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { endsSectionsWithNotes } from "../state.ts";
import { PageLengthField, type PageTabProps } from "./page-length-field.tsx";

/** Where the section starts, what its headers are and where its text stands on the page. */
export function LayoutTab(props: PageTabProps & { onBorders: () => void }) {
	return (
		<>
			<div class="page-setup__row">
				<ListSetting
					label={t("page-setup.section-start")}
					choices={SECTION_STARTS}
					chosen={props.look.sectionStart}
					nameOf={(start) => t(`page-setup.start-${start}`)}
					onChoose={(sectionStart) => props.onChange({ sectionStart })}
				/>
				<ListSetting
					label={t("page-setup.vertical-alignment")}
					choices={VERTICAL_ALIGNMENTS}
					chosen={props.look.verticalAlignment}
					nameOf={(alignment) => t(`page-setup.vertical-${alignment}`)}
					onChoose={(verticalAlignment) => props.onChange({ verticalAlignment })}
				/>
			</div>
			<div class="page-setup__ticks">
				<TickBox
					label={t("page-setup.suppress-endnotes")}
					checked={props.look.suppressEndnotes}
					disabled={!endsSectionsWithNotes()}
					onChange={(suppressEndnotes) => props.onChange({ suppressEndnotes })}
				/>
				<TickBox
					label={t("page-setup.odd-even")}
					checked={props.look.oddEven}
					onChange={(oddEven) => props.onChange({ oddEven })}
				/>
				<TickBox
					label={t("page-setup.first-page")}
					checked={props.look.firstPage}
					onChange={(firstPage) => props.onChange({ firstPage })}
				/>
			</div>
			<fieldset class="page-setup__row">
				<legend>{t("page-setup.from-edge")}</legend>
				<PageLengthField {...props} name="header" />
				<PageLengthField {...props} name="footer" />
			</fieldset>
			<div class="page-setup__more">
				<button type="button" disabled>
					{t("page-setup.line-numbers")}
				</button>
				<button type="button" onClick={() => props.onBorders()}>
					{t("page-setup.borders")}
				</button>
			</div>
		</>
	);
}
