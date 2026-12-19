---
title: "API Reference: MDX Compiler & TypeScript Interfaces"
description: "Comprehensive API specification and TypeScript interface definitions for the Verdigris WebOS MDX compiler."
version: "2.4.0"
status: "Production"
category: "API Reference"
tags: ["api", "compiler", "typescript", "interfaces", "functions"]
---

# API Reference: MDX Compiler & TypeScript Interfaces

This document outlines the programmatic API and TypeScript type definitions for the `VerdigrisMDXCompiler` service.

---

## 1. TypeScript Type Definitions

```typescript
export interface CompilerOptions {
  development?: boolean;
  jsxImportSource?: string;
  providerImportSource?: string;
  remarkPlugins?: PluggableList;
  rehypePlugins?: PluggableList;
  outputFormat?: 'function-body' | 'program';
  filename?: string;
}

export interface CompileResult {
  code: string;
  frontmatter: Record<string, unknown>;
  exports: string[];
  warnings: string[];
  dependencies: string[];
}

export interface MDXCompilerService {
  compile(source: string, options?: CompilerOptions): Promise<CompileResult>;
  compileSync(source: string, options?: CompilerOptions): CompileResult;
}
```

---

## 2. Core Compiler Methods

### `compile(source: string, options?: CompilerOptions): Promise<CompileResult>`

Asynchronously compiles an MDX source string into an executable ES module code string and extracts frontmatter metadata.

- **Parameters**:
  - `source`: Raw string containing Markdown text, JSX tags, and frontmatter.
  - `options`: Optional compiler configuration overrides.
- **Returns**: Promise resolving to `CompileResult`.
- **Throws**: `MDXCompilationError` if syntax parsing or AST transformation fails.
