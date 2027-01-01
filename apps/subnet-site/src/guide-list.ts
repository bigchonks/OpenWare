/** The repository's documents that the site shows as guides, in reading order. */
export const GUIDES = [
	{
		id: "openware",
		path: "README.md",
		group: "Start here",
		title: "What Openware is",
		text: "The apps, the subnet that builds them, and who does what.",
	},
	{
		id: "miner",
		path: "docs/guides/miner.md",
		group: "Miners",
		title: "Miner guide",
		text: "What you need, and the way from nothing to a first submission.",
	},
	{
		id: "default-miner",
		path: "docs/guides/default-miner.md",
		group: "Miners",
		title: "The default miner",
		text: "How it works with your AI, its page and every setting.",
	},
	{
		id: "rewards",
		path: "docs/guides/rewards.md",
		group: "Miners",
		title: "Rewards",
		text: "How work is checked, scored and paid, with an example.",
	},
	{
		id: "validator",
		path: "docs/guides/validator.md",
		group: "Validators",
		title: "Validator guide",
		text: "What a server needs, set-up and signed updates.",
	},
	{
		id: "scoring",
		path: "docs/scoring.md",
		group: "In detail",
		title: "Scoring",
		text: "The exact rules of a submission's score.",
	},
	{
		id: "incentives",
		path: "docs/incentives.md",
		group: "In detail",
		title: "Incentives",
		text: "The exact formulas from scores to weights.",
	},
	{
		id: "architecture",
		path: "docs/architecture.md",
		group: "In detail",
		title: "Architecture",
		text: "Who runs what, and how it fits together.",
	},
] as const;

export type Guide = (typeof GUIDES)[number];
export type GuideId = Guide["id"];

export const findGuide = (id: string): Guide | undefined => GUIDES.find((guide) => guide.id === id);

export interface GuideHeading {
	id: string;
	text: string;
	depth: number;
}

/** A guide as the build makes it from its Markdown file. */
export interface GuidePage {
	html: string;
	/** Its second and third level headings, in order. */
	headings: GuideHeading[];
}
