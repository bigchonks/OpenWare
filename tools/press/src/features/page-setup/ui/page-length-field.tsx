import { lengthRange, type PageLength, type PageLook } from "../../../model/page-settings.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { t } from "../../../text.ts";

/** What the tabs of the Page Setup dialog show, and what they hand on. */
export interface PageTabProps {
	readonly look: PageLook;
	readonly onChange: (changed: Partial<PageLook>) => void;
}

/** A length of the Page Setup dialog, under a name of its own or the usual one. */
export function PageLengthField(props: PageTabProps & { name: PageLength; label?: string }) {
	return (
		<LengthField
			label={props.label ?? t(`page-setup.${props.name}`)}
			unit={t("paragraph.centimetres")}
			value={props.look[props.name]}
			range={lengthRange(props.name)}
			scale={POINTS_PER_CENTIMETRE}
			step={0.1}
			onType={(length) => props.onChange({ [props.name]: length })}
		/>
	);
}
