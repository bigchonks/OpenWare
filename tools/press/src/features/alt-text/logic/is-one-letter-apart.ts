/** Whether one text is the other with one character put in, as typing or deleting a letter leaves it. */
export function isOneLetterApart(one: string, other: string): boolean {
	const [short, long] = one.length < other.length ? [one, other] : [other, one];
	if (long.length - short.length !== 1) return false;
	let same = 0;
	while (same < short.length && short[same] === long[same]) same += 1;
	return short.slice(same) === long.slice(same + 1);
}
