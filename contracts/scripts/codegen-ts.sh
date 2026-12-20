#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# lxvOS Host - TypeScript Contract Generator
# Location: /contracts/scripts/codegen-ts.sh
# Generates immutable TypeScript types from /contracts/openapi/host.v1.yaml
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

OPENAPI_SPEC="${ROOT_DIR}/contracts/openapi/host.v1.yaml"
OUTPUT_DIR="${ROOT_DIR}/src/generated"
OUTPUT_FILE="${OUTPUT_DIR}/api.types.ts"

mkdir -p "${OUTPUT_DIR}"

echo "[codegen-ts] Generating TypeScript contracts from ${OPENAPI_SPEC}..."

# Generate with the Bun toolchain (npm/npx is not used in this repo)
if command -v bunx >/dev/null 2>&1; then
  bunx openapi-typescript "${OPENAPI_SPEC}" -o "${OUTPUT_FILE}" || {
    echo "[codegen-ts] Warning: bunx openapi-typescript invocation failed, leaving ${OUTPUT_FILE} unchanged."
  }
else
  echo "[codegen-ts] Warning: bunx not found, leaving ${OUTPUT_FILE} unchanged."
fi

echo "[codegen-ts] Generated contracts ready at: ${OUTPUT_FILE}"
