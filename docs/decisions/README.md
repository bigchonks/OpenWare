# Decisions

Each record states the context, the decision and its consequences. The table in [PLAN.md section 17](../../PLAN.md#17-decisions) summarises them.

| Record | Decision |
|---|---|
| [D1](0001-where-code-runs.md) | Where code runs |
| [D2](0002-sealing-submissions.md) | Sealing submissions |
| [D3](0003-consensus.md) | Consensus |
| [D4](0004-human-review.md) | Human review |
| [D5](0005-licence.md) | Licence |
| [D6](0006-stack.md) | Stack |
| [D7](0007-how-work-is-chosen.md) | How work is chosen |
| [D8](0008-comparing-contributions.md) | Comparing contributions |
| [D9](0009-verifying-features.md) | Verifying features |
| [D10](0010-merges-per-round.md) | Merges per round |
| [D11](0011-rewards-and-merging.md) | Rewards and merging |
| [D12](0012-copies.md) | Copies |
| [D13](0013-bugs.md) | Bugs |
| [D14](0014-code-structure-and-platform.md) | Code structure and platform |
| [D15](0015-dependencies.md) | Dependencies |
| [D16](0016-repositories.md) | Repositories |
| [D17](0017-tool-network-access.md) | Tool network access |
| [D18](0018-scratch-storage-backend.md) | Scratch storage backend |
| [D19](0019-dependency-references.md) | Dependency references |
| [D20](0020-harness-sandbox.md) | Harness sandbox |
| [D21](0021-benchmark-definitions.md) | Benchmark definitions |
| [D22](0022-model-interface.md) | Model interface |
| [D23](0023-ratchet-metrics.md) | Ratchet metrics |
| [D24](0024-shared-fixtures.md) | Shared fixtures |
| [D25](0025-commitment-format.md) | Commitment format |
| [D26](0026-coordinator-storage.md) | Coordinator storage |
| [D27](0027-loop-tests.md) | Loop tests with scripted evidence |
| [D28](0028-hosting-and-releases.md) | Hosting and releases |
| [D29](0029-harness-in-containers.md) | The harness inside service containers |
| [D30](0030-release-uploads.md) | Release uploads |
| [D31](0031-platform-and-development.md) | Platform and development side |
| [D32](0032-bugs-in-the-spec.md) | Bugs in the spec |
| [D33](0033-signed-image-updates.md) | Signed image updates |
| [D34](0034-audit-reports-to-the-owner.md) | Audit findings go to the owner |
| [D35](0035-passkey-accounts.md) | Passkey accounts in our own Worker |
| [D36](0036-serverless-postgres.md) | Neon Postgres through Hyperdrive |
| [D37](0037-recovery-codes.md) | Recovery codes, no email |
| [D38](0038-analytics-engine.md) | Analytics in Workers Analytics Engine |
| [D39](0039-tool-styling-guidelines.md) | Tool styling guidelines enforced by checks |
| [D40](0040-landing-catalog-and-app-tiles.md) | Landing page, app catalog and generated app tiles |
| [D41](0041-accounts-in-the-harness.md) | Accounts in the harness, on PostgreSQL in the sandbox image |
| [D42](0042-development-sim.md) | A deterministic development sim beside the subnet |
| [D43](0043-features-count-when-complete.md) | A feature counts only when all its criteria are met |
| [D44](0044-tools-are-one-application.md) | A tool is one application: an interface spec, a frame and shared state |
| [D45](0045-claims-change-any-tool-code.md) | A claim may change any of the tool's code |
| [D46](0046-rust-benchmarks-count-fuel.md) | Rust benchmarks count fuel |
| [D47](0047-priority-groups-and-dependencies.md) | Features in priority groups, with dependencies |
| [D48](0048-suite-stylesheet.md) | A suite stylesheet that tools inherit and override |
| [D49](0049-native-tools.md) | Native tools in Rust and egui, tested through the accessibility tree |
| [D50](0050-validation-runs-code.md) | Validation runs code tests; the winner check runs the browser, with penalties by severity |
| [D51](0051-desktop-downloads.md) | Desktop tools are packaged for Windows and Linux and downloaded from the platform |
| [D52](0052-versions-and-in-app-updates.md) | Every tool has a version and a list of what is new; native tools update from inside, with signed downloads |
| [D53](0053-native-controls.md) | Native tools build their interface from one owner-written set of controls, proven with the interface check's own code |
| [D54](0054-tools-for-agents.md) | Every tool has a command line and an MCP server over its headless session, from owner code and a description written from the spec |
| [D55](0055-languages.md) | Every tool is in every language of the suite: catalogs miners write, shown by owner code, with specs and checks in English and a pseudo-language that proves the text is the catalog's |
| [D56](0056-suite-app.md) | The Suite app, a desktop program of the owner's, installs, opens, updates and removes every desktop app, from a release entry and a catalog address of its own, and installs only signed downloads |
| [D57](0057-dark-shell-and-similar-search.md) | The shell and the Suite app are dark only, with a new look and palette; the shell gets a tab bar on phones and quick search; both find apps by the well-known programs for the same work |
| [D58](0058-public-subnet-validates-with-code.md) | The public subnet validates with the same code tests: a submission claims nothing, no model takes part, and the coordinator runs the winner check and records its penalty in the ledger |
