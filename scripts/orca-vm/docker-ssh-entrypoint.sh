#!/usr/bin/env bash
# Container entrypoint: per-container SSH host keys, then sshd.
set -euo pipefail

# Base and auth images contain no host keys. Generate them on first start and
# keep them for this container's lifetime so clients can pin them.
ssh-keygen -A

if [ -n "${ORCA_SSH_PUBLIC_KEY:-}" ]; then
  mkdir -p /home/orca/.ssh
  printf '%s\n' "$ORCA_SSH_PUBLIC_KEY" > /home/orca/.ssh/authorized_keys
  chmod 700 /home/orca/.ssh
  chmod 600 /home/orca/.ssh/authorized_keys
  chown -R orca:orca /home/orca/.ssh
fi

mkdir -p /run/sshd
exec /usr/sbin/sshd -D -e
