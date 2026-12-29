#!/bin/sh
# Writes the settings of this server into .env, with new random secrets.
#   sh setup.sh bugreplay.example.com you@example.com
# If another web server on this machine already has the ports 80 and 443 (see compose.door.yml):
#   sh setup.sh --door bugreplay.example.com you@example.com
set -eu
cd "$(dirname "$0")"

files=compose.yml
if [ "${1:-}" = --door ]; then
  files=compose.yml:compose.door.yml
  shift
fi
domain="${1:-}"
email="${2:-}"
if [ -z "$domain" ] || [ -z "$email" ]; then
  echo "Usage: sh setup.sh [--door] bugreplay.example.com you@example.com" >&2
  exit 1
fi
if [ -e .env ]; then
  # New secrets would lock the server out of its own database.
  echo ".env already exists. Edit it, or delete it only if the server has no data yet." >&2
  exit 1
fi

random() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

umask 077
cat >.env <<EOF
COMPOSE_FILE=$files
DOMAIN=$domain

# The addresses. All three names must point to this server.
SITE_URL=https://$domain
SHOP_URL=https://shop.$domain
FILES_URL=https://files.$domain

# Only this person can create an account.
OWNER_EMAIL=$email
DEMO_PROJECT_KEY=pk_demo_shop

# Secrets of this server. Never share or commit them.
POSTGRES_PASSWORD=$(random)
JWT_ACCESS_SECRET=$(random)
S3_SECRET_ACCESS_KEY=$(random)

# Optional. Without a mail server, no alert emails are sent.
# SMTP_URL=smtps://user:password@smtp.example.com:465
# MAIL_FROM=BugReplay <alerts@example.com>
EOF
mkdir -p backups
echo "Written to $(pwd)/.env. Start with: docker compose up -d"
