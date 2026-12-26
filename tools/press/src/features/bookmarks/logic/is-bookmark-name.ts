/** Whether a text can name a bookmark of the user's: a letter, then letters, digits and underscores, `most` characters at most. */
export function isBookmarkName(text: string, most: number): boolean {
	return text.length <= most && /^\p{L}[\p{L}\p{M}\p{N}_]*$/u.test(text);
}
