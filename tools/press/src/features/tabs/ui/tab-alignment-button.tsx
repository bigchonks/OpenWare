import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { chooseNextAlignment, chosenAlignment } from "../state.ts";
import { TabGlyph } from "./tab-glyph.tsx";

function ChosenGlyph() {
	return <TabGlyph alignment={chosenAlignment()} size={16} />;
}

/** The button in the ruler's corner, which shows the kind of tab stop that a click on the ruler sets and goes on to the next one. */
export function TabAlignmentButton() {
	const action = () => {
		const alignment = t(`tabs.alignment-${chosenAlignment()}`);
		return { label: t("tabs.chosen-alignment", { alignment }), run: chooseNextAlignment };
	};
	return <IconButton name={t("tabs.choose-alignment")} action={action()} icon={ChosenGlyph} />;
}
