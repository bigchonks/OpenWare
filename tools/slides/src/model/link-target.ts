import { relationshipIds } from "./copy-related.ts";
import { slides } from "./document.ts";
import {
	OFFICE_RELATIONSHIPS,
	type OfficePackage,
	readPart,
	relationshipsOf,
	relationshipTo,
	withoutRelationships,
} from "./package.ts";
import type { DrawnLink } from "./read-link.ts";

/** The places that a link leads to from wherever it is, by the jump that its action names. */
const JUMPS = {
	"First Slide": "firstslide",
	"Last Slide": "lastslide",
	"Next Slide": "nextslide",
	"Previous Slide": "previousslide",
} as const;

/** A place that a link leads to from wherever it is, as commands take it. */
export type JumpName = keyof typeof JUMPS;

export const JUMP_NAMES = ["First Slide", "Last Slide", "Next Slide", "Previous Slide"] as const;

/** Where a link leads: an address outside the presentation, the slide of a part, or a place told from where the link is. */
export type LinkTarget =
	| { readonly address: string }
	| { readonly path: string }
	| { readonly jump: JumpName };

const JUMP_ACTION = "ppaction://hlinkshowjump?jump=";
const SLIDE_ACTION = "ppaction://hlinksldjump";

/** The kinds of relationship that links alone use. */
const LINK_KINDS: ReadonlySet<string> = new Set(["hyperlink", "slide"]);

/** Where a link of the slide at `path` leads, or undefined for a place that Slides does not know. */
export function targetOf(
	pack: OfficePackage,
	path: string,
	{ relationship, action }: DrawnLink,
): LinkTarget | undefined {
	const jump = JUMP_NAMES.find((name) => action === JUMP_ACTION + JUMPS[name]);
	if (jump !== undefined) return { jump };
	const found = relationshipsOf(pack, path).find(({ id }) => id === relationship);
	if (found === undefined) return undefined;
	if (action === SLIDE_ACTION) return { path: found.target };
	return action === "" && found.isExternal ? { address: found.target } : undefined;
}

/** A link from the slide at `path` to a target, and the package with the relationship that it needs. */
export function linkTo(
	pack: OfficePackage,
	path: string,
	target: LinkTarget,
	screenTip: string,
): { pack: OfficePackage; link: DrawnLink } {
	if ("jump" in target) {
		const action = JUMP_ACTION + JUMPS[target.jump];
		return { pack, link: { relationship: "", action, screenTip } };
	}
	const isExternal = "address" in target;
	const related = relationshipTo(pack, path, {
		type: `${OFFICE_RELATIONSHIPS}/${isExternal ? "hyperlink" : "slide"}`,
		target: isExternal ? target.address : target.path,
		isExternal,
	});
	const action = isExternal ? "" : SLIDE_ACTION;
	return { pack: related.pack, link: { relationship: related.id, action, screenTip } };
}

/** The package without the relationships of the slide at `path` that its links no longer use. */
export function withoutUnusedLinks(pack: OfficePackage, path: string): OfficePackage {
	const used = relationshipIds(readPart(pack, path));
	const unused = relationshipsOf(pack, path).filter(
		({ id, kind }) => LINK_KINDS.has(kind) && !used.has(id),
	);
	return withoutRelationships(pack, path, new Set(unused.map(({ id }) => id)));
}

/** The position of the slide that a place leads to from the one at `position`, passing over hidden slides, or undefined where there is none. */
function jumpFrom(position: number, jump: JumpName): number | undefined {
	const shown = slides().flatMap(({ hidden }, index) => (hidden ? [] : [index + 1]));
	switch (jump) {
		case "First Slide":
			return shown[0];
		case "Last Slide":
			return shown.at(-1);
		case "Next Slide":
			return shown.find((each) => each > position);
		case "Previous Slide":
			return shown.findLast((each) => each < position);
	}
}

/** The address, or the position of the slide, that a link on the slide at `position` leads to. Undefined for one that leads nowhere Slides can go. */
export function destinationOf(
	pack: OfficePackage,
	position: number,
	link: DrawnLink,
): string | number | undefined {
	const target = targetOf(pack, slides()[position - 1]?.path ?? "", link);
	if (target === undefined) return undefined;
	if ("address" in target) return target.address;
	if ("jump" in target) return jumpFrom(position, target.jump);
	const index = slides().findIndex(({ path }) => path === target.path);
	return index === -1 ? undefined : index + 1;
}
