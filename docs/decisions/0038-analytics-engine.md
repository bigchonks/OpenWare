# D38: Analytics in Workers Analytics Engine

Status: accepted.

## Context

`telemetry.event` lets tools report usage. It needs a store that respects privacy and stays cheap.

## Decision

The accounts Worker writes each event to Cloudflare Workers Analytics Engine: the tool, the event name and its properties, with no cookies, no IP address and no user id. The Worker checks the event name against the `telemetry_events` the tool's manifest declares in the current release, and limits the number and size of properties, before writing.

## Consequences

No third party receives usage data, and only aggregate counts can be queried. There is no ready-made dashboard; queries go through the Analytics Engine SQL API.
