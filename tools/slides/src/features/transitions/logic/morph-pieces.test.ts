// @vitest-environment node
import { expect, it } from "vitest";
import { momentOf } from "../../../shared/moment-of.ts";
import { morphPieces } from "./morph-pieces.ts";

const box = { name: "Box", kind: "shape", left: 0, top: 0, width: 100, height: 50, rotation: 0 };
const moved = { ...box, left: 200, width: 200 };
const other = { ...box, name: "Other" };

const morph = (share: number) =>
	morphPieces(momentOf(share, [], { width: 960, height: 540 }), [box, other], [moved], 1);

it("moves an object that both slides have, and fades the others", () => {
	const [, , leaving, fading, coming] = morph(0);
	expect(leaving?.look.transform).toContain("translate(0px, 0px)");
	expect(coming?.look).toMatchObject({ opacity: 0, origin: "300px 25px" });
	expect(coming?.look.transform).toContain("translate(-250px, 0px) rotate(0deg) scale(0.5, 1)");
	expect(fading?.look).toEqual({ opacity: 1 });
	expect(morph(1).at(-1)?.look.transform).toContain("translate(0px, 0px)");
	expect(morph(1)[3]?.look).toEqual({ opacity: 0 });
});
