---
layout: article
title: "ADR 0001: Protocol Selection — GraphQL Selection Sets & Batching vs REST & Realtime"
description: "Architecture Decision Record governing when Verdigris WebOS subsystems select Appwrite GraphQL over REST or Realtime endpoints."
version: "2.5.0"
status: "Accepted"
category: "Architecture Decision Record"
parent_spec: "/docs/apis/graphql/index.mdx"
tags: ["adr", "graphql", "rest", "realtime", "architecture"]
---

# ADR 0001: Protocol Selection — GraphQL Selection Sets & Batching vs REST & Realtime

## Status
Accepted (2026-12-17)

## Context
Appwrite exposes identical platform capabilities across [REST](/docs/apis/rest), [GraphQL](/docs/apis/graphql), and [Realtime](/docs/apis/realtime), with two key boundaries: OAuth2 flows are exclusive to REST, and live WebSocket event streaming is exclusive to Realtime. Verdigris WebOS clients frequently hydrate composite desktop views (account identity + locale + project list) across mobile and constrained networks.

## Decision
1. **Use GraphQL (`/v1/graphql`)** when composite screens require multiple resources in one round-trip (single-operation or array batching) or when strict field selection sets reduce payload size by >50%.
2. **Use REST (`/v1/*`)** for OAuth2 redirect handshakes, binary streaming downloads where HTTP range/CDN headers apply, and Go backend `sdk-for-go` CRUD wrappers (`internal/appwrite/`).
3. **Use Realtime** exclusively for push-based state subscriptions (active window sync, notification streams, live database row listeners).

## Consequences
- **Positive**: Up to 92% reduction in JSON response bytes on identity/metadata probes and 50%+ reduction in initial desktop boot round-trips.
- **Negative**: Requires explicit handling of HTTP `200` partial failure envelopes (`data.<field>: null` + `errors[]`) rather than relying solely on HTTP status codes.
