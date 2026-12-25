/** Which item of a kind is meant: the one with a number, one so many on or back, or one by its name. */
export type Target =
	| { readonly kind: "number"; readonly number: number }
	| { readonly kind: "step"; readonly by: number }
	| { readonly kind: "name"; readonly name: string };

/** A number that counts from 1, with + or - before it for one that counts from the cursor. */
const NUMBER = /^([+-]?)0*([1-9]\d*)$/;

/** The number that a text is, or else the name. */
function readText(text: string): Target | undefined {
	const [, sign, digits] = NUMBER.exec(text) ?? [];
	if (digits === undefined) return text === "" ? undefined : { kind: "name", name: text };
	const number = Number(digits);
	if (sign === "") return { kind: "number", number };
	return { kind: "step", by: sign === "-" ? -number : number };
}

/** What a number or a text asks to go to: 3, "3", "+1", "-2" or a name. Undefined for a value that asks for nothing there is. */
export function readTarget(value: unknown): Target | undefined {
	if (typeof value === "string") return readText(value.trim());
	const target = typeof value === "number" ? readText(String(value)) : undefined;
	return target?.kind === "name" ? undefined : target;
}
