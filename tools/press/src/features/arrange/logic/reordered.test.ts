import { expect, test } from "vitest";
import { type OrderMove, reordered } from "./reordered.ts";

const move = (items: string, chosen: string, way: OrderMove) =>
	reordered([...items], new Set(chosen), way).join("");

test("Chosen items go one place on, past one that stays", () => {
	expect(move("abcd", "a", "forward")).toBe("bacd");
	expect(move("abcd", "ab", "forward")).toBe("cabd");
	expect(move("abcd", "ac", "forward")).toBe("badc");
	expect(move("abcd", "d", "backward")).toBe("abdc");
	expect(move("abcd", "bd", "backward")).toBe("badc");
});

test("Chosen items at the end stay there and keep their order", () => {
	expect(move("abcd", "cd", "forward")).toBe("abcd");
	expect(move("abcd", "ab", "backward")).toBe("abcd");
	expect(move("abcd", "bd", "forward")).toBe("acbd");
});

test("Chosen items go all the way in their own order", () => {
	expect(move("abcd", "ca", "to-front")).toBe("bdac");
	expect(move("abcd", "db", "to-back")).toBe("bdac");
	expect(move("", "", "to-back")).toBe("");
});
