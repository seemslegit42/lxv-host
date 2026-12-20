#!/usr/bin/env bash
# Shared helpers for the docker-ssh environment recipe scripts.
set -euo pipefail

ORCA_VM_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_DIR="$ORCA_VM_DIR"
REPO_ROOT="$(cd "$ORCA_VM_DIR/../.." && pwd)"
STATE_FILE="${ORCA_VM_STATE_FILE:-$ORCA_VM_DIR/docker-ssh-state.json}"
SSH_DIR="$ORCA_VM_DIR/ssh"

log() { printf '[docker-ssh] %s\n' "$*" >&2; }
die() { log "error: $*"; exit 1; }

require_command() {
  command -v "$1" >/dev/null 2>&1 || die "required command not found: $1"
}

require_docker() {
  require_command docker
  docker info >/dev/null 2>&1 || die "docker daemon is not running"
}

# Read a dotted key from the state file, falling back to the given default.
state_get() {
  local key="$1" fallback="${2:-}" value=""
  require_command node
  if [[ -f "$STATE_FILE" ]]; then
    value="$(node -e '
      const fs = require("fs");
      const [file, key] = process.argv.slice(1);
      try {
        let value = JSON.parse(fs.readFileSync(file, "utf8"));
        for (const part of key.split(".")) value = value?.[part];
        if (value !== undefined && value !== null) process.stdout.write(String(value));
      } catch {}
    ' "$STATE_FILE" "$key" 2>/dev/null || true)"
  fi
  printf '%s' "${value:-$fallback}"
}

# Merge key=value assignments (dotted keys allowed) into the state file.
state_set() {
  [[ $# -gt 0 ]] || return 0
  require_command node
  node -e '
    const fs = require("fs");
    const [file, ...pairs] = process.argv.slice(1);
    let data = {};
    try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    for (const pair of pairs) {
      const i = pair.indexOf("=");
      const parts = pair.slice(0, i).split(".");
      const value = pair.slice(i + 1);
      let obj = data;
      for (const part of parts.slice(0, -1)) {
        if (typeof obj[part] !== "object" || obj[part] === null) obj[part] = {};
        obj = obj[part];
      }
      obj[parts[parts.length - 1]] = value;
    }
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  ' "$STATE_FILE" "$@"
}

# Repo-local SSH key used to connect to the environment (gitignored).
ensure_ssh_key() {
  local key="$SSH_DIR/id_ed25519"
  mkdir -p "$SSH_DIR"
  chmod 700 "$SSH_DIR"
  if [[ ! -f "$key" ]]; then
    ssh-keygen -q -t ed25519 -N '' -C 'orca-docker-ssh' -f "$key"
  fi
  chmod 600 "$key"
  printf '%s' "$key"
}

known_hosts_file() { printf '%s' "${HOME}/.ssh/known_hosts"; }

# Remove only the [127.0.0.1]:<port> entry, hashed or not, keeping everything else.
known_hosts_remove() {
  local port="$1" file
  file="$(known_hosts_file)"
  [[ -f "$file" ]] || return 0
  ssh-keygen -R "[127.0.0.1]:$port" -f "$file" >/dev/null 2>&1 || true
  rm -f "$file.old"
}

# Remove the endpoint entry only when it still holds the host key we recorded.
known_hosts_remove_if_matching() {
  local port="$1" key="$2" file line
  file="$(known_hosts_file)"
  [[ -f "$file" && -n "$port" && -n "$key" ]] || return 0
  line="$(awk -v endpoint="[127.0.0.1]:$port" '$1 == endpoint { print; exit }' "$file")"
  [[ -n "$line" ]] || return 0
  if [[ "$line" == "[127.0.0.1]:$port $key" ]]; then
    known_hosts_remove "$port"
  fi
}

known_hosts_add() {
  local port="$1" key="$2" file
  file="$(known_hosts_file)"
  mkdir -p "$(dirname "$file")"
  chmod 700 "$(dirname "$file")"
  touch "$file"
  known_hosts_remove "$port"
  printf '[127.0.0.1]:%s %s\n' "$port" "$key" >> "$file"
}

container_name() {
  local recipe="${1:-docker-ssh}" instance="${2:-default}"
  printf 'orca-%s-%s' "$recipe" "$instance" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9_.-' '-'
}

container_port() {
  local container="$1"
  docker port "$container" 22/tcp 2>/dev/null | awk -F: 'NR == 1 { print $NF }'
}

# Wait until sshd is actually serving: the published port accepts connections
# before the container's sshd (and its host keys) is ready.
wait_for_sshd() {
  local container="$1" tries="${2:-120}" i
  for ((i = 0; i < tries; i++)); do
    if docker exec "$container" bash -c 'test -f /etc/ssh/ssh_host_ed25519_key.pub && pgrep -x sshd >/dev/null' 2>/dev/null; then
      return 0
    fi
    sleep 1
  done
  return 1
}
