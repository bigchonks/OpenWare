/** The first of `labels` that starts with what is typed, however its letters are, or what is typed itself. */
export function completedText(typed: string, labels: readonly string[]): string {
	if (typed === "") return typed;
	const small = typed.toLowerCase();
	const found = labels.find((label) => label.toLowerCase().startsWith(small));
	return found === undefined ? typed : typed + found.slice(typed.length);
}
