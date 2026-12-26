/** The last code point that Unicode has. */
const LAST = 0x10ffff;

/** The character with a code point, as UTF-16 writes it. */
export function characterAt(code: number): string {
	const units =
		code < 0x10000
			? [code]
			: [0xd800 + ((code - 0x10000) >> 10), 0xdc00 + ((code - 0x10000) & 0x3ff)];
	const view = new DataView(new ArrayBuffer(units.length * 2));
	units.forEach((unit, index) => {
		view.setUint16(index * 2, unit, true);
	});
	return new TextDecoder("utf-16le", { ignoreBOM: true }).decode(view);
}

/** The character whose code point is `hex`, such as 20AC, or undefined when there is none or it is one that no text shows, such as a control character. */
export function textCharacter(hex: string): string | undefined {
	if (!/^[0-9a-f]{1,6}$/i.test(hex)) return undefined;
	const code = Number.parseInt(hex, 16);
	if (code > LAST) return undefined;
	const character = characterAt(code);
	const isText = !/[\p{C}\p{Zl}\p{Zp}]/u.test(character) && character.codePointAt(0) === code;
	return isText ? character : undefined;
}

/** The visible character whose code point is `hex`, such as 2756, or undefined when there is none. */
export function codedCharacter(hex: string): string | undefined {
	const character = textCharacter(hex);
	return character === undefined || /[\p{Z}\p{M}]/u.test(character) ? undefined : character;
}

/** A character's code point in hex, with four digits at least, such as 00A9. */
export function characterCode(character: string): string {
	const code = character.codePointAt(0) ?? 0;
	return code.toString(16).toUpperCase().padStart(4, "0");
}
