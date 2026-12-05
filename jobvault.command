#!/bin/sh
# macOS: Finder에서 두 번 누르면 jobvault가 켜진다. 창을 닫으면 꺼진다.
cd "$(dirname "$0")" || exit 1
./jobvault "$@"
