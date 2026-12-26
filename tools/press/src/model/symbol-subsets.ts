import { CHARACTER_BLOCKS } from "./character-blocks.ts";
import { characterAt } from "./parse-xml.ts";

/** A Unicode block that a symbol is chosen from. */
export type BlockName = keyof typeof CHARACTER_BLOCKS;

/** The characters of one Unicode block that a font holds. */
export interface SymbolSubset {
	readonly name: BlockName;
	readonly characters: readonly string[];
}

/** What is known of the characters of the blocks, read once a symbol is first asked for. */
interface CharacterTable {
	readonly subsets: readonly SymbolSubset[];
	readonly names: ReadonlyMap<string, string>;
}

let table: CharacterTable | undefined;

/** The characters of a block with their names, from its lines of codes and names. */
function readBlock(lines: string): [character: string, name: string][] {
	return lines
		.trim()
		.split("\n")
		.map((line) => {
			const end = line.indexOf(" ");
			return [characterAt(Number.parseInt(line.slice(0, end), 16)), line.slice(end + 1)];
		});
}

function readTable(): CharacterTable {
	const blocks = Object.entries(CHARACTER_BLOCKS) as [BlockName, string][];
	const read = blocks.map(([name, lines]) => ({ name, named: readBlock(lines) }));
	return {
		subsets: read.map(({ name, named }) => ({ name, characters: named.map(([each]) => each) })),
		names: new Map(read.flatMap(({ named }) => named)),
	};
}

function characterTable(): CharacterTable {
	table ??= readTable();
	return table;
}

/** The blocks of which a font holds characters, as `holds` tells of each character. */
export function symbolSubsets(holds: (codePoint: number) => boolean): SymbolSubset[] {
	return characterTable()
		.subsets.map(({ name, characters }) => ({
			name,
			characters: characters.filter((character) => holds(character.codePointAt(0) ?? 0)),
		}))
		.filter((subset) => subset.characters.length > 0);
}

/** The Unicode name of a character, or undefined for one that is in none of the blocks. */
export function characterName(character: string): string | undefined {
	return characterTable().names.get(character);
}
