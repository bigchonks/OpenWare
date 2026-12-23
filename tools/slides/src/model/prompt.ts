import { t } from "../text.ts";
import type { DrawnObject } from "./objects.ts";
import { plainText } from "./text.ts";

/** The prompt of an empty placeholder of a type. */
function promptFor(type: string): string {
	if (type === "title" || type === "ctrTitle") return t("prompt.title");
	if (type === "subTitle") return t("prompt.subtitle");
	return type === "pic" ? t("prompt.picture") : t("prompt.text");
}

/** What an object shows in the slide editor while it is an empty placeholder, such as Click to add title; null for any other. */
export function promptOf({ placeholder, text }: DrawnObject): string | null {
	const isEmpty = placeholder !== null && text !== null && plainText(text) === "";
	return isEmpty ? promptFor(placeholder) : null;
}
