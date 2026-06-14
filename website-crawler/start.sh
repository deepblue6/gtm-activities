#!/bin/bash
# One-command startup for the website crawler
# Usage: bash start.sh

set -e
cd "$(dirname "$0")"

# Check Node.js
if ! command -v node &> /dev/null; then
    echo ""
    echo "ERROR: Node.js is not installed!"
    echo ""
    echo "Install it:"
    echo "  Mac:     brew install node"
    echo "  Windows: download from https://nodejs.org"
    echo ""
    exit 1
fi

# Check if dependencies are installed
if [ ! -d "node_modules" ]; then
    echo "Installing dependencies (first time only)..."
    npm install
    echo ""
fi

# Check proxies
if [ ! -f "proxies.txt" ]; then
    echo ""
    echo "ERROR: No proxies.txt found!"
    echo ""
    echo "Create it:"
    echo "  cp proxies.txt.example proxies.txt"
    echo ""
    echo "Then paste your proxies (one per line): ip:port:username:password"
    echo ""
    exit 1
fi

echo ""
echo "Starting crawler server..."
echo "Once you see 'Listening on port...', open a NEW terminal and run:"
echo ""
echo "    cd website-crawler"
echo "    node crawl-list.js"
echo ""
echo "---"
echo ""

node server.js
