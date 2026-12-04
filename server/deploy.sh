#!/bin/sh
# Puts the built server (server/dist/server.mjs) on the server machine and (re)starts it there in Docker.
# Usage: `npm run server:deploy` (HOST and PORT may be set in the environment). API_URL and API_SECRET (where
# results are reported, and the secret shared with the API: its game.secret) are read from server/.env if it exists.
set -e
HERE="$(dirname "$0")"
[ -f "$HERE/.env" ] && . "$HERE/.env"
HOST="${HOST:-mikserver}"
PORT="${PORT:-3100}"
DIR="steel-front-server"
NAME="steel-front-server"

ssh "$HOST" "mkdir -p $DIR && umask 077 && printf 'PORT=%s\nAPI_URL=%s\nAPI_SECRET=%s\n' '$PORT' '$API_URL' '$API_SECRET' > $DIR/env"
scp -q "$HERE/dist/server.mjs" "$HOST:$DIR/server.mjs"
ssh "$HOST" "docker rm -f $NAME >/dev/null 2>&1; docker run -d --name $NAME --restart unless-stopped \
	-p $PORT:$PORT --env-file \$HOME/$DIR/env -v \$HOME/$DIR/server.mjs:/app/server.mjs:ro node:24-alpine node /app/server.mjs >/dev/null \
	&& sleep 2 && docker logs --tail 3 $NAME"
