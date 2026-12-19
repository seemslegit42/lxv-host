---
title: "Conceptual Architecture: Security, Sandboxing & XSS Mitigation"
description: "Rigorous security hardening guidelines, Content Security Policy (CSP) integration rules, and XSS defense mechanisms for MDX processing."
version: "2.4.0"
status: "Production"
category: "Conceptual Architecture"
tags: ["security", "sandbox", "xss", "csp", "hardening", "mitigation"]
---

# Conceptual Architecture: Security, Sandboxing & XSS Mitigation

MDX permits embedded JSX and raw JavaScript expressions within documentation files. Without strict architectural boundaries, malicious documentation contributions could execute arbitrary code, steal session tokens, or perform Cross-Site Scripting (XSS) attacks.

---

## 1. Threat Model & Attack Vectors

| Threat Vector | Description | Mitigation Strategy |
| :--- | :--- | :--- |
| **XSS via Raw HTML / JSX** | Malicious `<script>` injection or event handler execution (`onerror`, `onload`). | Rehype sanitize filter + AST attribute blocklisting. |
| **Prototype Pollution** | Malicious frontmatter overriding Object prototypes during parsing. | Strict JSON schema validation & Object.freeze on parsed metadata. |
| **Arbitrary Code Execution** | Malicious inline expressions (`{eval('...')}`) executing in host process. | Static AST expression visitor analysis + restricted evaluation context. |

---

## 2. Content Security Policy (CSP) Integration

All MDX documents served by Verdigris WebOS adhere to a strict Content Security Policy header:

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-{NONCE}'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none';
```

- **No `unsafe-eval`**: Inline JavaScript compilation is restricted to build-time or pre-compiled server modules. Runtime client evaluation of arbitrary strings is strictly prohibited.
- **Nonce-Based Scripts**: All inline state hydration scripts require cryptographic nonces matching the HTTP header.

---

## 3. Sandboxing & Expression Filtering

Before compilation, AST expression nodes (`MdxExpression`) undergo rigorous AST traversal to block restricted identifiers:

```typescript
const FORBIDDEN_IDENTIFIERS = new Set([
  'eval', 'Function', 'setTimeout', 'setInterval', 'XMLHttpRequest', 'fetch', 'localStorage', 'sessionStorage', 'document.cookie'
]);

export function validateASTExpressions(node: ASTNode): void {
  // Traversal and validation logic rejecting forbidden identifiers
}
```
