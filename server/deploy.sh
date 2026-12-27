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
IMAGE="node:24-alpine"

# Without them the server still runs, but records nothing and knows nobody's name: said aloud, not found out later
if [ -z "$API_URL" ] || [ -z "$API_SECRET" ]; then
	echo "warning: API_URL or API_SECRET is not set (server/.env): battles will not be recorded, everyone is a guest" >&2
fi

# The image first: when it cannot be fetched, the server that is running stays
ssh "$HOST" "docker pull -q $IMAGE >/dev/null"
# The settings go through the connection, not on a command line, where anyone on either machine would see the secret
printf 'PORT=%s\nAPI_URL=%s\nAPI_SECRET=%s\n' "$PORT" "$API_URL" "$API_SECRET" |
	ssh "$HOST" "mkdir -p $DIR && umask 077 && cat > $DIR/env && chmod 600 $DIR/env"
scp -q "$HERE/dist/server.mjs" "$HOST:$DIR/server.mjs"
# Stopped, not killed: the server hands the results it still holds to the hosting before it goes
ssh "$HOST" "docker stop -t 15 $NAME >/dev/null 2>&1; docker rm -f $NAME >/dev/null 2>&1; docker run -d --name $NAME --restart unless-stopped \
	-p $PORT:$PORT --env-file \$HOME/$DIR/env -v \$HOME/$DIR/server.mjs:/app/server.mjs:ro $IMAGE node /app/server.mjs >/dev/null \
	&& sleep 3 && docker logs --tail 3 $NAME && test \"\$(docker inspect -f '{{.State.Running}} {{.RestartCount}}' $NAME)\" = 'true 0'" || {
	echo "the server did not start on $HOST: docker logs $NAME" >&2
	exit 1
}
