import type { OfficePackage } from "./package.ts";

/** Whether two packages hold the same parts. The XML of parts is compared; other files must be the same ones. */
export function isSameContent(first: OfficePackage, second: OfficePackage): boolean {
	if (first.parts.size !== second.parts.size) return false;
	return [...first.parts].every(([path, part]) => {
		const other = second.parts.get(path);
		if (part === other) return true;
		if (other === undefined || part instanceof Uint8Array) return false;
		return JSON.stringify(part) === JSON.stringify(other);
	});
}
