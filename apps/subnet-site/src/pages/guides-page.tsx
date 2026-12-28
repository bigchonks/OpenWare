import { For } from "solid-js";

const REPOSITORY = import.meta.env.VITE_REPOSITORY_URL ?? "";

const GUIDES = [
	{
		path: "README.md",
		title: "What Openware is",
		text: "The apps, the subnet that builds them, and who does what.",
	},
	{
		path: "docs/guides/miner.md",
		title: "Miner guide",
		text: "What you need, and the way from nothing to a first submission.",
	},
	{
		path: "docs/guides/default-miner.md",
		title: "The default miner",
		text: "How it works with your AI, its page and every setting.",
	},
	{
		path: "docs/guides/rewards.md",
		title: "Rewards",
		text: "How work is checked, scored and paid, with an example.",
	},
	{
		path: "docs/guides/validator.md",
		title: "Validator guide",
		text: "What a server needs, set-up and signed updates.",
	},
	{ path: "llms.txt", title: "llms.txt", text: "The repository explained for coding agents." },
	{ path: "docs/scoring.md", title: "Scoring", text: "The exact rules of a submission's score." },
	{
		path: "docs/incentives.md",
		title: "Incentives",
		text: "The exact formulas from scores to weights.",
	},
	{
		path: "docs/architecture.md",
		title: "Architecture",
		text: "Who runs what, and how it fits together.",
	},
];

const link = (path: string) =>
	REPOSITORY === "" ? null : `${REPOSITORY.replace(/\/+$/, "")}/blob/main/${path}`;

export function GuidesPage() {
	return (
		<>
			<div class="intro">
				<h1>Guides</h1>
				<p>The guides live in the repository, next to the code they describe.</p>
			</div>
			<ul class="guide-list">
				<For each={GUIDES}>
					{(guide) => (
						<li>
							{link(guide.path) === null ? (
								<strong>{guide.title}</strong>
							) : (
								<a href={link(guide.path) ?? ""}>{guide.title}</a>
							)}{" "}
							<code>{guide.path}</code>
							<p>{guide.text}</p>
						</li>
					)}
				</For>
			</ul>
		</>
	);
}
