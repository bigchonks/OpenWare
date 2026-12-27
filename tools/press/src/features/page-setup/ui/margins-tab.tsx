import { facesPages, MULTIPLE_PAGES } from "../../../model/multiple-pages.ts";
import { GUTTER_POSITIONS, ORIENTATIONS } from "../../../model/page-settings.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import { PageLengthField, type PageTabProps } from "./page-length-field.tsx";

/** The margins of the pages, which way they stand and how they go together. */
export function MarginsTab(props: PageTabProps) {
	const isFacing = () => facesPages(props.look.multiplePages);
	const names = {
		Portrait: () => t("orientation.portrait"),
		Landscape: () => t("orientation.landscape"),
	};
	return (
		<>
			<div class="page-setup__row">
				<PageLengthField {...props} name="top" />
				<PageLengthField {...props} name="bottom" />
				<PageLengthField
					{...props}
					name="left"
					label={isFacing() ? t("page-setup.inside") : t("page-setup.left")}
				/>
				<PageLengthField
					{...props}
					name="right"
					label={isFacing() ? t("page-setup.outside") : t("page-setup.right")}
				/>
				<PageLengthField {...props} name="gutter" />
				<ListSetting
					label={t("page-setup.gutter-position")}
					choices={GUTTER_POSITIONS}
					chosen={props.look.gutterPosition}
					disabled={isFacing()}
					nameOf={(position) => t(`page-setup.gutter-${position}`)}
					onChoose={(gutterPosition) => props.onChange({ gutterPosition })}
				/>
			</div>
			<div class="page-setup__row">
				<div class="page-setup__side-by-side">
					<RadioChoices
						label={t("orientation.menu")}
						hasHeading={true}
						choices={ORIENTATIONS.map((each) => [each, names[each]()] as const)}
						chosen={props.look.orientation}
						disabled={props.look.multiplePages === "Book fold"}
						onChoose={(orientation) => props.onChange({ orientation })}
					/>
				</div>
				<ListSetting
					label={t("page-setup.multiple-pages")}
					choices={MULTIPLE_PAGES}
					chosen={props.look.multiplePages}
					nameOf={(multiplePages) => t(`page-setup.pages-${multiplePages}`)}
					onChoose={(multiplePages) => props.onChange({ multiplePages })}
				/>
			</div>
		</>
	);
}
