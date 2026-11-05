import { createSignal, For, Show } from "solid-js";
import { releases } from "../releases.ts";
import { Link } from "./link.tsx";

export function Home() {
	const [query, setQuery] = createSignal("");
	const shown = () => {
		const words = query().trim().toLowerCase();
		return releases
			.tools()
			.filter((tool) => `${tool.name} ${tool.description}`.toLowerCase().includes(words));
	};
	return (
		<section class="page" aria-labelledby="home-heading">
			<h1 id="home-heading">Tools</h1>
			<label class="field">
				<span>Search tools</span>
				<input
					type="search"
					value={query()}
					onInput={(event) => setQuery(event.currentTarget.value)}
				/>
			</label>
			<Show
				when={shown().length > 0}
				fallback={
					<p class="muted">{query() === "" ? "No tools are published yet." : "No tools match."}</p>
				}
			>
				<ul class="tool-grid">
					<For each={shown()}>
						{(tool) => (
							<li class="tool-card">
								<h2 class="tool-card__name">
									<Link href={`/t/${tool.id}`}>{tool.name}</Link>
								</h2>
								<p class="tool-card__description">{tool.description}</p>
								<Link href={`/tools/${tool.id}`} class="tool-card__about">
									About {tool.name}
								</Link>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</section>
	);
}
