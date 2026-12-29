import { t } from "../text.ts";
import { changedSettings } from "./changed-settings.ts";
import { describeSettings } from "./describe-format.ts";
import type { ShownStyle } from "./held-style.ts";
import { NO_LIST } from "./list-names.ts";
import type { ShownFormat } from "./style-format.ts";
import { styleLabel } from "./style-list.ts";

/** What is told of a style's tab stops, borders and list. */
function describeOthers({ tabs, borders, numbering }: ShownFormat, inherited: ShownFormat) {
	const positions = tabs.map(({ position }) => t("changes.points", { size: position })).join(" ");
	const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
	return [
		...(isSame(tabs, inherited.tabs) ? [] : [t("edit-styles.told-tabs", { positions })]),
		...(isSame(borders, inherited.borders)
			? []
			: [t("edit-styles.told-borders", { setting: t(`borders.setting-${borders.setting}`) })]),
		...(numbering === inherited.numbering || numbering === NO_LIST
			? []
			: [t("edit-styles.told-list", { name: numbering })]),
	];
}

/** What a dialog tells of a style: what it sets that the style it is based on does not, and how it goes with others. */
export function describedStyle(settings: ShownStyle, inherited: ShownFormat): string {
	const format = describeSettings({
		font: changedSettings(inherited.font, settings.font),
		paragraph: changedSettings(inherited.paragraph, settings.paragraph),
	});
	const [name] = settings.name.split(",");
	const isFollowed = settings.next !== "" && settings.next !== name;
	return [
		...(format === "" ? [] : [format]),
		...describeOthers(settings, inherited),
		...(settings.autoUpdate ? [t("edit-styles.auto-update")] : []),
		...(settings.addToGallery ? [t("edit-styles.told-gallery")] : []),
		t("edit-styles.told-base", { name: styleLabel(settings.basedOn) }),
		...(isFollowed ? [t("edit-styles.told-next", { name: styleLabel(settings.next) })] : []),
	].join(", ");
}
