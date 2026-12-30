import { mergeStates } from "@openware/tool-sdk/merge";
import { findPart, type OfficePackage } from "./package.ts";
import { withPartsInUse } from "./parts-in-use.ts";
import { writeXml } from "./xml.ts";

type Part = ReturnType<OfficePackage["parts"]["get"]>;

/** The parts that hold XML, by the ends of their names. */
const XML_PART = /\.(xml|rels|vml)$/i;

/** The XML of a part, written the same way whoever wrote the part, or undefined for one that holds none. */
function xmlOf(pack: OfficePackage, path: string): string | undefined {
	if (!XML_PART.test(path)) return undefined;
	try {
		const root = findPart(pack, path);
		return root && new TextDecoder().decode(writeXml(root));
	} catch {
		// It is not well formed.
		return undefined;
	}
}

/** Merges the part at `path`, which both sides changed. One that holds no XML is `mine`. */
function mergeXmlPart(
	path: string,
	base: OfficePackage,
	mine: OfficePackage,
	theirs: OfficePackage,
): Part {
	const [was, my, their] = [base, mine, theirs].map((pack) => xmlOf(pack, path));
	if (was === undefined || my === undefined || their === undefined) return mine.parts.get(path);
	const merged = mergeStates(was, my, their);
	if (merged === their) return theirs.parts.get(path);
	return merged === my ? mine.parts.get(path) : new TextEncoder().encode(String(merged));
}

/** The part at `path` with what either side changed in it, or undefined when either took it out. */
function mergePart(
	path: string,
	base: OfficePackage,
	mine: OfficePackage,
	theirs: OfficePackage,
): Part {
	const [was, my, their] = [base, mine, theirs].map(({ parts }) => parts.get(path));
	if (my === was) return their;
	if (their === was || their === my) return my;
	return my && their && mergeXmlPart(path, base, mine, theirs);
}

/**
 * Merges two packages that were both made from `base`: what either changed is in the result, and
 * where both changed the same thing, `mine` is kept. To take a step of one person back and leave
 * what others did since, merge what the package was before the step into what it is now.
 */
export function mergePackages(
	base: OfficePackage,
	mine: OfficePackage,
	theirs: OfficePackage,
): OfficePackage {
	const paths = new Set([base, theirs, mine].flatMap(({ parts }) => [...parts.keys()]));
	const parts = new Map<string, NonNullable<Part>>();
	for (const path of paths) {
		const part = mergePart(path, base, mine, theirs);
		if (part !== undefined) parts.set(path, part);
	}
	return withPartsInUse({ parts }, [base, mine]);
}
