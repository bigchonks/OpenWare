# D22: Model interface

Status: accepted. [D65](0065-audit-model-on-the-owner-page.md) adds Anthropic's Messages API beside chat completions, and moves the audit model's settings from environment variables to the owner page.

## Context

The browser agent and the quality review need a model. The provider is not chosen yet. Some providers accept sampling settings such as temperature; current Claude models reject them, and none offer a seed for every request.

## Decision

The harness speaks the chat-completions format through a small client of its own, configured with environment variables. Sampling settings are optional and sent only when configured. Tool use is never forced. Agreement comes from the majority of 3 agent runs, the median of 3 reviews, and the stake-weighted median across validators. A scripted model stands in for tests and for running without a key.

## Consequences

Any provider with a chat-completions endpoint works without code changes. Choosing a provider later means setting four variables and pinning the model name.
