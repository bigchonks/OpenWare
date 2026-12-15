import { describe, expect, it } from "vitest";
import { decode, encode } from "./headless-protocol.ts";

/** `value` sent as headless-child.ts sends it and read back. */
const carried = (value: unknown) => decode(JSON.parse(JSON.stringify(encode(value))));

describe("the headless protocol's encoding", () => {
	it.each([
		["undefined", undefined],
		["numbers JSON lacks", [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0]],
		["a bigint", 2n ** 70n],
		["dates", [new Date(1_700_000_000_000), new Date(Number.NaN)]],
		["a map with object keys", new Map<unknown, unknown>([[{ a: 1 }, new Set([undefined])]])],
		["bytes", { name: "a.pdf", bytes: new Uint8Array([0, 1, 255]) }],
		["other binary data", [new Float32Array([0.5, -1]), new Int16Array([-2]), new ArrayBuffer(3)]],
		["a part of a larger buffer", new Uint8Array(new Uint8Array([1, 2, 3, 4]).buffer, 1, 2)],
		["objects with undefined and a $ key", { $: "map", v: [undefined, { $: 1 }], gone: undefined }],
	])("carries %s", (_name, value) => {
		expect(carried(value)).toStrictEqual(value);
	});

	it("keeps the -0 that JSON loses", () => {
		expect(Object.is(carried(-0), -0)).toBe(true);
	});

	it("refuses a kind it does not know", () => {
		expect(() => decode({ $: "Function", v: "return 1" })).toThrow("unknown kind: Function");
	});
});
