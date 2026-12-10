/** `name` ending with `.extension`, which is added unless it is already there in any case. */
export function withExtension(name: string, extension: string): string {
	return name.toLowerCase().endsWith(`.${extension}`) ? name : `${name}.${extension}`;
}
