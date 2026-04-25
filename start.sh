#!/bin/bash
# Voice to Claude - 开机自启动脚本
cd "$(dirname "$0")"
mkdir -p logs
node server.mjs >> logs/server.log 2>> logs/server.err &
