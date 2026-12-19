---
title: "Conceptual Architecture: AST Pipelines & Plugin Lifecycles"
description: "Detailed specification of the Verdigris WebOS MDX parsing, Abstract Syntax Tree transformation, plugin lifecycles, and runtime execution contexts."
version: "2.4.0"
status: "Production"
category: "Conceptual Architecture"
tags: ["ast", "unified", "remark", "rehype", "plugin-lifecycle", "parser"]
---

# Conceptual Architecture: AST Pipelines & Plugin Lifecycles

This document details the architectural mechanics of the Verdigris WebOS MDX compilation engine. The engine transforms raw Markdown + JSX source strings into highly optimized, executable JavaScript render functions and structured Abstract Syntax Trees (ASTs).

---

## 1. End-to-End Compilation Pipeline

The pipeline operates across five sequential, immutable transformation stages:

```
[Raw MDX Source] 
       │
       ▼ (Stage 1: Lexical Parsing)
   [MDAST (Markdown AST)]
       │
       ▼ (Stage 2: Remark Transforms)
   [Enhanced MDAST]
       │
       ▼ (Stage 3: MDX JSX Compilation)
   [MDXast (Node Embedding)]
       │
       ▼ (Stage 4: Rehype HTML Transformation)
   [HAST (HTML AST)]
       │
       ▼ (Stage 5: Code Generation & Bundling)
[Executable ESM Module & Metadata]
```

### Stage Breakdown

1. **Lexical Parsing (`remark-parse`)**: Converts the incoming string buffer into a Markdown Abstract Syntax Tree (MDAST) adhering to the CommonMark and GFM specifications.
2. **Remark Plugin Pipeline (`remark-*`)**: Applies semantic transformers (e.g., frontmatter extraction, table of contents generation, admonition resolution) directly to the MDAST.
3. **MDX JSX Compilation (`mdx-ast-util`)**: Parses embedded JSX elements, expressions, and ESM import/export statements into specialized MDX AST nodes (`MdxJsxFlowElement`, `MdxJsxTextElement`, `MdxExpression`).
4. **Rehype Transformation (`rehype-*`)**: Translates MDAST nodes into HTML Abstract Syntax Trees (HAST), applying code syntax highlighting (`rehype-highlight`), slugification (`rehype-slug`), and auto-link headers.
5. **Code Generation (`mdx-compiler`)**: Compiles the final HAST and embedded JSX expressions into an ES Module export containing a default `MDXContent` component render function alongside exported frontmatter metadata.

---

## 2. Plugin Lifecycle & Execution Hooks

Plugins in the Verdigris WebOS MDX engine hook into three distinct lifecycle phases:

```typescript
export interface MDXPluginLifecycle {
  phase: 'preprocess' | 'transform' | 'postprocess';
  priority: number;
  execute(tree: Node, file: VFile, context: CompilationContext): Promise<Node | void> | Node | void;
}
```

- **Preprocess**: Operates on raw string buffers prior to tokenization (e.g., macro expansion, custom directive preprocessing).
- **Transform**: Intercepts intermediate ASTs (MDAST or HAST) to inject nodes, sanitize attributes, or rewrite component identifiers.
- **Postprocess**: Validates generated code output, injects runtime telemetry headers, or verifies security constraints against AST nodes.

---

## 3. Runtime Execution Contexts

During runtime rendering, MDX components execute within one of two isolated contexts depending on trust tier:

1. **Trusted Host Context**: Executes server-side (SSR) or within the core WebOS bundle with full access to framework bindings.
2. **Sandboxed Worker Context**: Executes inside a locked-down iframe or Web Worker utilizing a structured message-passing protocol (`postMessage`) for untrusted user-submitted documentation plugins.
