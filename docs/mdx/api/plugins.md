---
title: "API Reference: Remark/Rehype Plugins & Error-Handling Matrix"
description: "Specification for custom Remark and Rehype plugins, lifecycle hooks, and error-handling matrices."
version: "2.4.0"
status: "Production"
category: "API Reference"
tags: ["plugins", "remark", "rehype", "error-handling", "hooks"]
---

# API Reference: Remark/Rehype Plugins & Error-Handling Matrix

This specification defines the extension points and error-handling protocols for custom transformation plugins in the Verdigris WebOS MDX pipeline.

---

## 1. Custom Plugin Interface

```typescript
import type { Plugin } from 'unified';
import type { Root as MDASTRoot } from 'mdast';

export interface CustomPluginOptions {
  strictMode?: boolean;
  prefix?: string;
}

export const webosRemarkPlugin: Plugin<[CustomPluginOptions?], MDASTRoot> = (options = {}) => {
  return (tree, file) => {
    // AST traversal and transformation logic
  };
};
```

---

## 2. Error-Handling Matrix

| Error Code | Category | Root Cause | Recovery / Mitigation Action |
| :--- | :--- | :--- | :--- |
| `ERR_MDX_SYNTAX` | Parsing | Malformed JSX tag or unclosed markdown fence. | Abort compilation; return line/column coordinates in VFile messages. |
| `ERR_PLUGIN_TIMEOUT` | Execution | A custom remark/rehype plugin hung during async traversal. | Enforce 5000ms watchdog timer; terminate plugin execution. |
| `ERR_SCHEMA_VIOLATION` | Validation | Frontmatter YAML failed JSON schema verification. | Fallback to default empty metadata and emit non-fatal warning. |
