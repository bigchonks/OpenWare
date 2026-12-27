import { For } from "solid-js";

const REPOSITORY = import.meta.env.VITE_REPOSITORY_URL ?? "";

const GUIDES = [
	{
		path: "docs/guides/miner.md",
		title: "Miner guide",
		text: "Set up, find open tasks, check and submit work.",
	},
	{
		path: "docs/guides/validator.md",
		title: "Validator guide",
		text: "Hardware, set-up, signed updates and running the validator.",
	},
	{ path: "llms.txt", title: "llms.txt", text: "The repository explained for coding agents." },
	{ path: "docs/scoring.md", title: "Scoring", text: "How a submission is scored." },
	{ path: "docs/incentives.md", title: "Incentives", text: "How scores become weights." },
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
