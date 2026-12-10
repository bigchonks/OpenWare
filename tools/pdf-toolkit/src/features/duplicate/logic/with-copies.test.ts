import { describe, expect, it } from "vitest";
import { withCopies } from "./with-copies.ts";

const page = (id: string, number: number) => ({
	id,
	file: "alpha.pdf",
	number,
});

describe("withCopies", () => {
	it("puts a copy of each chosen page right after it", () => {
		const result = withCopies([page("a", 1), page("b", 2)], new Set(["a"]), (p) => `${p.id}+`);
		expect(result).toEqual([page("a", 1), { ...page("a+", 1), copy: true }, page("b", 2)]);
	});
});
