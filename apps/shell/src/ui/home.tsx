import { For } from "solid-js";
import { TOOLS } from "../registry.ts";
import { Link } from "./link.tsx";

export function Home() {
	return (
		<section class="home" aria-labelledby="home-heading">
			<h1 id="home-heading">Tools</h1>
			<ul class="tool-grid">
				<For each={TOOLS}>
					{(tool) => (
						<li>
							<Link href={`/t/${tool.id}`} class="tool-card">
								<span class="tool-card__name">{tool.name}</span>
								<span class="tool-card__description">{tool.description}</span>
							</Link>
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}
