#!/usr/bin/env bash
# Create the FREE production Supabase project (Frankfurt) and write .env.production.local (git-ignored, mode 600)
# for the guarded db:production:* commands. Prints no secret. Run from the repo root: bash scripts/create-production-db.sh
set -euo pipefail
umask 077
ORG=kavinxvaqktcsyffwrko
STAGING_REF=kvxfocjuuprfphmatfih
NAME=phlife-production
REGION=eu-central-1
SB="npx -y supabase@2.121.0"
TOKEN=$(cat ~/.supabase/access-token)
api() { curl -sf -H "Authorization: Bearer $TOKEN" "https://api.supabase.com/v1$1"; }

git check-ignore -q .env.production.local || { echo "STOP: .env.production.local is not git-ignored"; exit 1; }
[ -f .env.production.local ] && { echo "STOP: .env.production.local already exists; not overwriting it."; exit 1; }
[ "$(api /organizations/$ORG | python3 -c 'import sys,json;print(json.load(sys.stdin)["plan"])')" = free ] || { echo "STOP: the org is not on the Free plan; this script only creates free projects."; exit 1; }
if api /projects | python3 -c "import sys,json;sys.exit(0 if any(p['name']=='$NAME' for p in json.load(sys.stdin)) else 1)"; then
  echo "STOP: a project named $NAME already exists."; exit 1
fi

PW=$(head -c 32 /dev/urandom | xxd -p -c 64)
REF=$($SB projects create "$NAME" --org-id "$ORG" --region "$REGION" --db-password "$PW" -o json 2>/dev/null | python3 -c 'import sys,json;r=sys.stdin.read();print(json.loads(r[r.index("{"):])["id"])')
[ -n "$REF" ] && [ "$REF" != "$STAGING_REF" ] || { echo "STOP: project creation failed or returned the staging ref."; exit 1; }
echo "Created $NAME ($REF) in $REGION. Waiting until it is healthy…"
for i in $(seq 1 60); do
  st=$(api "/projects/$REF" | python3 -c 'import sys,json;print(json.load(sys.stdin)["status"])')
  [ "$st" = ACTIVE_HEALTHY ] && break; sleep 10
done
echo "Status: $st"

# Session-mode pooler (port 5432) connection, the same kind staging uses.
POOL=$(api "/projects/$REF/config/database/pooler" | python3 -c '
import sys,json
rows=json.load(sys.stdin); rows=rows if isinstance(rows,list) else [rows]
r=next((x for x in rows if x.get("database_type")=="PRIMARY"), rows[0])
print(r["db_host"], r["db_user"], r["db_name"])')
read -r HOST USER DB <<<"$POOL"
# The shared pooler identifies the project by the user name: postgres.<ref>.
case "$HOST" in *pooler.supabase.com) [[ "$USER" == *.* ]] || USER="postgres.$REF" ;; esac
ENC_PW=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1], safe=""))' "$PW")
CA="${HOME}/.config/phlife/certs/supabase-root.crt"
cat > .env.production.local <<ENV
# Supabase PRODUCTION database (phlife-production) — local only, ignored by Git. Written by create-production-db.sh.
# Used only by npm run db:production:check | db:production:migrate | db:production:verify. Never by dev/start.
PHLIFE_DB_TARGET=production
PRODUCTION_SUPABASE_PROJECT_REF=$REF
STAGING_SUPABASE_PROJECT_REF=$STAGING_REF
DATABASE_URL=postgresql://$USER:$ENC_PW@$HOST:5432/$DB
DATABASE_SSL_CA=$CA
ENV
chmod 600 .env.production.local
unset PW ENC_PW
echo "Wrote .env.production.local (host $HOST, project $REF). No password was printed."
echo "Next: npm run db:production:check"
