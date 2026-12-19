---
layout: article
title: "ADR 0002: Model Parameter Prefix Mapping (`$` to `_`)"
description: "Architecture Decision Record documenting Appwrite's internal parameter prefix translation from REST `$` to GraphQL `_`."
version: "2.5.0"
status: "Accepted"
category: "Architecture Decision Record"
parent_spec: "/docs/apis/graphql/index.mdx"
tags: ["adr", "graphql", "schema", "model-parameters", "rest-parity"]
---

# ADR 0002: Model Parameter Prefix Mapping (`$` to `_`)

## Status
Accepted (2026-12-17)

## Context
In the GraphQL grammar specification (Section 2.10, Variables), the `$` token prefix is syntactically reserved exclusively for GraphQL variable identifiers (`$tableId: String!`). Appwrite's REST and TablesDB models use `$`-prefixed system attributes (`$id`, `$tableId`, `$databaseId`, `$createdAt`, `$updatedAt`, `$permissions`).

## Decision
All Appwrite GraphQL schema types and operation parameters normalize system attributes by substituting the leading `$` sigil with an underscore (`_`):
- `$id` → `_id`
- `$tableId` → `_tableId`
- `$databaseId` → `_databaseId`
- `$createdAt` → `_createdAt`
- `$updatedAt` → `_updatedAt`
- `$permissions` → `_permissions`

Shared TypeScript mappers (see `normalizeRestKeyToGraphQL` in `../examples/graphql-client.ts`) must translate system field names deterministically when projecting shared REST/TablesDB contracts onto GraphQL selection sets.

## Consequences
- **Positive**: 100% GraphQL specification compliance across all standard parsers, IDE language servers, and code generators.
- **Negative**: Developers porting REST queries directly to GraphQL must remember to convert `$`-prefixed system fields to `_`-prefixed fields.
