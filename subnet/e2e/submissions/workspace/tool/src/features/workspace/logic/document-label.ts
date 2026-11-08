/** What the workspace says about the open document, such as "alpha.pdf, 3 pages, 1 selected". */
export function documentLabel(name: string, pages: number, selected: number): string {
	const count = `${name}, ${pages} ${pages === 1 ? "page" : "pages"}`;
	return selected > 0 ? `${count}, ${selected} selected` : count;
}
