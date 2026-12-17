# D65: The audit model is set on the owner page, in either endpoint style

Status: accepted. [D66](0066-ai-security-review-in-the-owner-checks.md) gives the model to the security reviews in the winner check and before production; the owner page calls it the AI model.

## Context

The post-merge security audit is the only use of a model ([D58](0058-public-subnet-validates-with-code.md)). [D22](0022-model-interface.md) gave it a chat-completions client configured with environment variables. Setting the model then meant editing the coordinator's `.env` file on the server and restarting it, and a provider that offers only Anthropic's Messages API could not be used.

## Decision

- **Both styles.** Every model setting takes an endpoint style: OpenAI-compatible chat completions, or Anthropic's Messages API through Anthropic's SDK. The agent miner already offered both; the audit now does too.
- **Set on the owner page.** The owner enters the style, URL, model, API key and optional request settings under Audit model on the subnet site's owner page. The coordinator sends the model one short request and saves the settings only if it answers. The environment variables for the model are gone.
- **Kept out of the database.** The coordinator keeps the settings in a file in its work folder that only its user can read, so the key is in none of the daily database backups. The page gets the key's last 4 characters, never the key. A saved key is sent only to the endpoint it was entered for: a change of style or URL needs the key again.

## Consequences

- Choosing or changing the audit model needs the admin token and the owner page, and no server access or restart.
- Losing the coordinator's work folder loses the audit model, which is entered again on the page. Merges wait for their audit until then.
- The Anthropic style sends adaptive thinking by default. An Anthropic-compatible endpoint that does not accept it needs `{"thinking": null}` in the request settings.
