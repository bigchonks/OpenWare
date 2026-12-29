import type { LucideProps } from "lucide-solid";
import {
	BetweenHorizontalEnd,
	BetweenHorizontalStart,
	ListIndentDecrease,
	ListIndentIncrease,
	Rows2,
	Rows3,
	Rows4,
	TextAlignCenter,
	TextAlignEnd,
	TextAlignJustify,
	TextAlignStart,
} from "lucide-solid";
import { type Component, Index } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import type { ParagraphSettings } from "../../../model/paragraph-settings.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { formatSteps } from "../logic/format-steps.ts";
import type { StyleForm } from "../state.ts";

const ALIGNMENTS = [
	{ alignment: "Left", name: "align.left", icon: TextAlignStart },
	{ alignment: "Centred", name: "align.centre", icon: TextAlignCenter },
	{ alignment: "Right", name: "align.right", icon: TextAlignEnd },
	{ alignment: "Justified", name: "align.justify", icon: TextAlignJustify },
] as const;

const LINE_SPACINGS = [
	{ lineSpacing: "Single", name: "edit-styles.single", icon: Rows4 },
	{ lineSpacing: "1.5 lines", name: "edit-styles.one-and-a-half", icon: Rows3 },
	{ lineSpacing: "Double", name: "edit-styles.double", icon: Rows2 },
] as const;

const STEPS = [
	{ step: "moreSpace", name: "edit-styles.more-space", icon: BetweenHorizontalStart },
	{ step: "lessSpace", name: "edit-styles.less-space", icon: BetweenHorizontalEnd },
	{ step: "lessIndent", name: "indents.decrease", icon: ListIndentDecrease },
	{ step: "moreIndent", name: "indents.increase", icon: ListIndentIncrease },
] as const;

/** A button that sets something of a paragraph, pressed while that is what it has. */
interface FormatButton {
	readonly name: string;
	readonly icon: Component<LucideProps>;
	readonly sets: Arguments;
	readonly isOn?: boolean;
}

function buttonsFor(paragraph: ParagraphSettings): FormatButton[] {
	const steps = formatSteps(paragraph);
	return [
		...ALIGNMENTS.map(({ alignment, name, icon }) => ({
			...{ name: t(name), icon, sets: { alignment } },
			isOn: paragraph.alignment === alignment,
		})),
		...LINE_SPACINGS.map(({ lineSpacing, name, icon }) => ({
			...{ name: t(name), icon, sets: { lineSpacing } },
			isOn: paragraph.lineSpacing === lineSpacing,
		})),
		...STEPS.map(({ step, name, icon }) => ({ name: t(name), icon, sets: steps[step] })),
	];
}

/** The alignment, the line spacing, the space and the indent of a style of paragraphs. */
export function ParagraphButtons(props: { form: StyleForm }) {
	const settings = () => props.form.draft().settings;
	const actionOf = ({ name, sets, isOn }: FormatButton): MenuAction => ({
		label: name,
		disabled: settings().type === "Character",
		...(isOn !== undefined && { checked: isOn }),
		run: () => props.form.change({ paragraph: sets }),
	});
	// Each button stays as its settings change, as it would lose the focus otherwise.
	return (
		<fieldset class="style-form__buttons" aria-label={t("edit-styles.paragraph-buttons")}>
			<Index each={buttonsFor(settings().paragraph)}>
				{(button) => (
					<IconButton name={button().name} action={actionOf(button())} icon={button().icon} />
				)}
			</Index>
		</fieldset>
	);
}
