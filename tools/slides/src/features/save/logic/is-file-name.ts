/** Characters that no file name may hold on every system. */
const NOT_IN_NAMES = /[\\/:*?"<>|\p{Cc}]/u;

/** Whether a file can have `name`, of at most `most` characters, on every system. */
export function isFileName(name: string, most: number): boolean {
	return name.trim() !== "" && name.length <= most && !NOT_IN_NAMES.test(name);
}
