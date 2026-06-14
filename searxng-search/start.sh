#!/bin/bash
# One-command startup for SearXNG search
# Usage: bash start.sh

set -e
cd "$(dirname "$0")"

# Check Python
if ! command -v python3 &> /dev/null; then
    echo ""
    echo "ERROR: Python 3 is not installed!"
    echo ""
    echo "Install it:"
    echo "  Mac:     brew install python3"
    echo "  Windows: download from https://python.org"
    echo ""
    exit 1
fi

# Check Docker
if ! command -v docker &> /dev/null; then
    echo ""
    echo "ERROR: Docker is not installed!"
    echo ""
    echo "Install Docker Desktop from: https://docker.com/products/docker-desktop"
    echo "Then open the Docker Desktop app."
    echo ""
    exit 1
fi

# Check Docker is running
if ! docker info &> /dev/null 2>&1; then
    echo ""
    echo "ERROR: Docker is not running!"
    echo ""
    echo "Open the Docker Desktop app and wait for it to start."
    echo "You'll see the whale icon in your menu bar when it's ready."
    echo ""
    exit 1
fi

# Install Python deps
pip3 install -q httpx 2>/dev/null || pip install -q httpx

# Check proxies
if [ ! -f "proxies.txt" ]; then
    echo ""
    echo "ERROR: No proxies.txt found!"
    echo ""
    echo "Create it:"
    echo "  cp proxies.txt.example proxies.txt"
    echo ""
    echo "Then paste your proxies (one per line): http://user:pass@ip:port"
    echo ""
    exit 1
fi

# Check if SearXNG is already running
if curl -s http://localhost:8080 > /dev/null 2>&1; then
    echo ""
    echo "SearXNG is already running!"
    echo ""
else
    echo ""
    echo "Setting up SearXNG (first time takes ~30 seconds)..."
    echo ""
    python3 setup.py
fi

echo ""
echo "Ready! Now run your searches:"
echo ""
echo "  Single query:    python3 search.py"
echo "  Bulk queries:    python3 search-list.py"
echo ""
echo "(Put your queries in queries.txt first — see queries.txt.example)"
echo ""
