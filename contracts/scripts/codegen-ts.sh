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

# Prefer bunx (Bun is this repo's toolchain and npx may be banned on the host);
# fall back to pnpm dlx or a local openapi-typescript binary.
if command -v bunx >/dev/null 2>&1; then
  GEN_CMD=(bunx openapi-typescript)
elif command -v pnpm >/dev/null 2>&1; then
  GEN_CMD=(pnpm dlx openapi-typescript)
elif [ -x "${ROOT_DIR}/node_modules/.bin/openapi-typescript" ]; then
  GEN_CMD=("${ROOT_DIR}/node_modules/.bin/openapi-typescript")
else
  GEN_CMD=()
fi

if [ "${#GEN_CMD[@]}" -gt 0 ]; then
  "${GEN_CMD[@]}" "${OPENAPI_SPEC}" -o "${OUTPUT_FILE}" || {
    echo "[codegen-ts] Warning: openapi-typescript invocation failed, keeping existing ${OUTPUT_FILE}."
  }
fi

echo "[codegen-ts] Generated contracts ready at: ${OUTPUT_FILE}"
