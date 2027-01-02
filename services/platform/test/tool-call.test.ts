import { expect, test } from "vitest";
import { parsedCall } from "../src/assistant/tool-call.ts";

const read = (text: string) => parsedCall("c", "run", text);

test("Arguments are read as they are", () => {
	expect(read('{"a": "x\\ny \\u00e9 \\"q\\" \\\\v"}').args).toEqual({ a: 'x\ny é "q" \\v' });
	expect(read(" ").args).toEqual({});
});

test("Strings that JSON would not take are mended", () => {
	expect(read('{"text": "14 Ashgrove Road\\vBristol"}')).toEqual({
		...{ id: "c", name: "run" },
		args: { text: "14 Ashgrove Road\vBristol" },
	});
	expect(read('{"text": "one\ntwo\tthree"}').args).toEqual({ text: "one\ntwo\tthree" });
	expect(read('{"text": "it\\\'s 5\\% and \\d"}').args).toEqual({ text: "it's 5\\% and \\d" });
});

test("What is no object is a problem", () => {
	for (const text of ["[1]", "{", '"a"', '{"a": }'])
		expect(read(text)).toMatchObject({ args: {}, problem: expect.stringContaining("JSON object") });
});
