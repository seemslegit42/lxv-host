---
title: "ADR 0002: Sandbox Execution Context & PostMessage RPC Architecture"
description: "Architecture Decision Record detailing the isolation of untrusted MDX documentation plugins and interactive components via iframe sandboxing."
version: "2.4.0"
status: "Accepted"
category: "Architecture Decision Record"
tags: ["adr", "sandbox", "iframe", "security", "rpc"]
---

# ADR 0002: Sandbox Execution Context & PostMessage RPC Architecture

## Context & Problem Statement
To enable community-contributed documentation extensions and live interactive widgets within Verdigris WebOS, we needed an isolation mechanism to prevent untrusted code execution from compromising the host desktop environment.

## Decision Outcome
**Chosen Option**: Realm-isolated iframe sandboxing with strict `sandbox` attribute flags (`allow-scripts`, no `allow-same-origin`) and asynchronous `postMessage` RPC communication channels.

### Consequences
- **Positive**: Absolute process isolation preventing DOM access, cookie theft, or prototype pollution of the host WebOS session.
- **Negative**: Requires strict message serialization overhead for interactive component prop passing.
