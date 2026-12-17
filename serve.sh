#!/bin/sh
cd "$(dirname "$0")" && echo "Chess coach: http://localhost:${1:-8000}" && python3 -m http.server "${1:-8000}"
