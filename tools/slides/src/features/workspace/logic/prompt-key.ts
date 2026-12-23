/** The key of the prompt that an empty placeholder of a type shows, such as Click to add title. */
export function promptKey(
	type: string,
): "prompt.title" | "prompt.subtitle" | "prompt.picture" | "prompt.text" {
	if (type === "title" || type === "ctrTitle") return "prompt.title";
	if (type === "subTitle") return "prompt.subtitle";
	return type === "pic" ? "prompt.picture" : "prompt.text";
}
