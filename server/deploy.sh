#!/bin/sh
# Puts the built ranked server (server/dist/server.mjs) on its machine and restarts it there.
# Usage: `npm run server:deploy` (HOST, an SSH host, and DIR on it may be set in the environment).
# The machine runs a Docker Compose project in DIR: the service `game`, Node on server.mjs, behind Caddy, its settings
# (API_URL, API_SECRET, PORT) in DIR/env. The script touches neither: only server.mjs, whose last build it keeps beside
# it under the time it was put there. A battle that is on is never cut short: the script refuses, and is run again later.
set -e
HERE="$(dirname "$0")"
HOST="${HOST:-lookatstars}"
DIR="${DIR:-steel-front-server}"
WANTED="$(sed -n 's/^export const PROTOCOL = \([0-9]*\).*/\1/p' "$HERE/../game/protocol.ts")"

# What the server says of itself (`GET /status`), asked from inside its container
status() {
	ssh "$HOST" "cd $DIR && docker compose exec -T game wget -qO- http://127.0.0.1:3100/status" || true
}

now="$(status)"
case "$now" in
*'"state":"idle"'*) ;;
'') echo "the server on $HOST does not answer: putting the new build there all the same" >&2 ;;
*)
	echo "a battle is on ($now): run it again when it is over" >&2
	exit 1
	;;
esac

scp -q "$HERE/dist/server.mjs" "$HOST:$DIR/server-new.mjs"
# Written into the same file, not moved over it: the container holds that very file
ssh "$HOST" "cd $DIR && cp -p server.mjs server-\$(date -r server.mjs +%Y%m%d-%H%M).mjs && cat server-new.mjs > server.mjs &&
	rm server-new.mjs && docker compose restart -t 15 game"

for _ in 1 2 3 4 5 6 7 8 9 10; do
	sleep 1
	now="$(status 2>/dev/null)"
	case "$now" in
	*"\"protocol\":$WANTED,"*)
		echo "the server on $HOST is up: $now"
		exit 0
		;;
	esac
done
echo "the server on $HOST did not come up with protocol $WANTED (it says: ${now:-nothing}): docker compose logs game" >&2
echo "back to the last build: cat server-<its time>.mjs > server.mjs, then docker compose restart game" >&2
exit 1
