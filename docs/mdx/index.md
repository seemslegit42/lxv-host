---
title: "MDX System Documentation Suite: Master Index"
description: "Enterprise-grade, dual-purpose specification for the Verdigris WebOS MDX compilation, transformation, sandboxing, and execution engine."
version: "2.4.0"
status: "Production"
author: "Verdigris WebOS Architecture Board"
last_updated: "2026-12-17"
schema_version: "https://json-schema.org/draft/2020-12/schema"
tags: ["mdx", "ast", "compiler", "specification", "architecture", "security", "ssr"]
---

# MDX System Documentation Suite

Welcome to the canonical specification and architectural reference for the **Verdigris WebOS MDX Engine**. This documentation suite is engineered dual-purpose: optimized for senior engineering human cognition through rigorous progressive disclosure, and structured for deterministic machine ingestion (RAG pipelines, vector databases, automated AST validators, and CI/CD policy enforcers).

---

## Directory Hierarchy & Taxonomy

```
docs/mdx/
├── index.md                              # Master Index & Metadata Manifest
├── conceptual/                           # Architectural Guides & Deep Dives
│   ├── architecture.md                   # AST Pipelines, Plugin Lifecycle & Runtime Execution
│   ├── hydration.md                      # State Hydration, SSR Memory Management & Benchmarks
│   └── security.md                       # Sandboxing, XSS Mitigation & CSP Enforcement
├── api/                                  # API & Interface Specifications
│   ├── compiler.md                       # Compiler Specification & TypeScript AST Interfaces
│   └── plugins.md                        # Remark/Rehype Plugin Hooks & Error-Handling Matrices
├── adr/                                  # Architecture Decision Records
│   ├── 0001-mdx-parser-selection.md      # ADR: Unified / Remark / Rehype Pipeline
│   └── 0002-sandbox-execution-context.md # ADR: Isolated iframe & Web Worker Sandboxing
├── schemas/                              # Machine-Readable JSON/YAML Schemas
│   ├── mdx-config.schema.json            # Configuration Schema Validator
│   └── ast-node.schema.json              # AST Node & Metadata Schema
└── examples/                             # Production Code, Test Suites & CI Pipelines
    ├── compiler.spec.ts                  # Fully Typed Compiler Implementation & Vitest Suite
    └── ci-pipeline.yml                   # GitHub Actions Doc Validation & Build Pipeline
```

---

## Machine-Readable Manifest & System Capabilities

| Dimension | Specification | Verification Standard |
| :--- | :--- | :--- |
| **Parser Engine** | Unified v11 / Remark v15 / Rehype v13 | Strict AST Compliance (MDAST & HAST) |
| **Execution Sandbox** | Realm-isolated iframe with strict CSP & PostMessage RPC | Zero prototype pollution vectors |
| **SSR / SSG Hydration** | React / Angular hybrid component streaming with zero memory leakage | WeakMap registry & explicit teardown hooks |
| **Type Safety** | 100% TypeScript Strict Mode (`noImplicitAny`, `strictNullChecks`) | `tsc --noEmit` exit code 0 |
| **Performance SLA** | Build time < 5ms per document; Runtime render < 1.2ms | Vitest benchmark suite |

---

## Cross-Referencing Map

- **For Pipeline Architects**: Review [Conceptual Architecture](./conceptual/architecture.md) and [ADR-0001](./adr/0001-mdx-parser-selection.md).
- **For Security Engineers**: Review [Security & Sandboxing](./conceptual/security.md) and [ADR-0002](./adr/0002-sandbox-execution-context.md).
- **For Plugin Developers**: Review [API Plugins](./api/plugins.md) and [AST Node Schema](./schemas/ast-node.schema.json).
- **For CI/CD & Testing**: Review [Compiler Implementation & Tests](./examples/compiler.spec.ts) and [CI Pipeline](./examples/ci-pipeline.yml).
- **For Protocol Specifications**: Review the [Appwrite GraphQL API Specification](../apis/graphql/index.mdx).
