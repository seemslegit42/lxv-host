#!/usr/bin/env bash
# Destroy the Docker container backing this workspace environment.
# Reads the lifecycle payload on stdin; prints nothing on stdout.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

payload=""
if [[ ! -t 0 ]]; then
  payload="$(cat || true)"
fi

resource_id=""
recorded_port=""
recorded_host_key=""
instance_id=""
if [[ -n "$payload" ]]; then
  parsed="$(printf '%s' "$payload" | node -e '
    let raw = "";
    process.stdin.on("data", (chunk) => (raw += chunk));
    process.stdin.on("end", () => {
      try {
        const payload = JSON.parse(raw);
        const result = payload.recipeResult ?? payload;
        const userData = result.userData ?? {};
        process.stdout.write([
          userData.resourceId ?? "",
          userData.port ?? "",
          userData.hostKey ?? "",
          payload.instanceId ?? result.instanceId ?? "",
        ].map(String).join("\t"));
      } catch {}
    });
  ' || true)"
  IFS=$'\t' read -r resource_id recorded_port recorded_host_key instance_id <<<"$parsed" || true
fi

recipe_id="${ORCA_RECIPE_ID:-docker-ssh}"
instance_id="${instance_id:-${ORCA_VM_INSTANCE_ID:-}}"

container="$resource_id"
from_payload=1
if [[ -z "$container" ]]; then
  from_payload=0
  [[ -n "$instance_id" ]] || die "destroy: no resourceId in the recipe result and no instance id in the environment"
  container="$(container_name "$recipe_id" "$instance_id")"
fi

if docker inspect "$container" >/dev/null 2>&1; then
  port="${recorded_port:-$(container_port "$container")}"
  [[ -n "$port" ]] && known_hosts_remove "$port"
  docker rm -f "$container" >/dev/null
  log "removed container $container"
elif [[ "$from_payload" -eq 1 ]]; then
  if [[ -n "$recorded_port" && -n "$recorded_host_key" ]]; then
    known_hosts_remove_if_matching "$recorded_port" "$recorded_host_key"
  fi
  log "container $container is already gone"
else
  die "destroy: container $container not found for instance $instance_id"
fi
