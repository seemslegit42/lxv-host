---
title: "ADR 0001: Selection of Unified, Remark, and Rehype Compilation Stack"
description: "Architecture Decision Record detailing the evaluation and adoption of the unified ecosystem for MDX processing."
version: "2.4.0"
status: "Accepted"
category: "Architecture Decision Record"
tags: ["adr", "unified", "remark", "rehype", "ast"]
---

# ADR 0001: Selection of Unified, Remark, and Rehype Compilation Stack

## Context & Problem Statement
Verdigris WebOS requires an extensible, high-performance MDX compilation engine capable of transforming rich system documentation into executable UI components. We needed to choose between custom regex-based parsers, legacy markdown libraries, or a standardized AST ecosystem.

## Considered Options
1. **Custom Regex & String Replacement**: Lightweight but brittle, highly susceptible to edge-case parsing failures and XSS vulnerabilities.
2. **Marked + Custom JSX Splitter**: Decent markdown performance, but lacks robust AST manipulation capabilities and seamless JSX embedding.
3. **Unified / Remark / Rehype Ecosystem**: Industry-standard, highly modular AST processor with rich plugin ecosystem (remark-parse, rehype-stringify, mdx).

## Decision Outcome
**Chosen Option**: Option 3 (Unified / Remark / Rehype Ecosystem).

### Consequences
- **Positive**: Complete compliance with CommonMark and GFM specifications; robust plugin architecture; seamless AST transformations.
- **Negative**: Initial bundle size overhead, mitigated by server-side pre-compilation during build and SSR phases.
