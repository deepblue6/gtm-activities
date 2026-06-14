"""
Run this ONCE to set up SearXNG with your proxies.

    python3 setup.py

Reads proxies from proxies.txt (one per line, format: http://user:pass@ip:port)
"""

import subprocess
import sys
import os
import time

PROXY_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "proxies.txt")


def load_proxies():
    if not os.path.exists(PROXY_FILE):
        print(f"\nMissing proxies.txt — create it with one proxy per line.")
        print(f"Format: http://user:pass@ip:port\n")
        print(f"See proxies.txt.example for reference.\n")
        sys.exit(1)

    proxies = []
    with open(PROXY_FILE) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#"):
                proxies.append(line)

    if not proxies:
        print("proxies.txt is empty")
        sys.exit(1)

    return proxies


def run(cmd):
    print(f"  $ {cmd}")
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if result.returncode != 0 and result.stderr:
        print(f"    {result.stderr.strip()}")
    return result.returncode == 0


def main():
    print("\nSetting up SearXNG with proxies\n")

    proxies = load_proxies()
    print(f"  Loaded {len(proxies)} proxies from proxies.txt\n")

    # 1. Stop old container if exists
    print("1. Cleaning up old container...")
    run("docker stop searxng 2>/dev/null")
    run("docker rm searxng 2>/dev/null")

    # 2. Start fresh SearXNG
    print("\n2. Starting SearXNG...")
    if not run("docker run -d -p 8080:8080 -e SEARXNG_BASE_URL=http://localhost:8080/ --name searxng searxng/searxng"):
        print("\nFailed to start Docker. Is Docker running?")
        sys.exit(1)

    # 3. Wait for container
    print("\n3. Waiting for container to start...")
    time.sleep(3)

    # 4. Build settings.yml with proxies
    print("\n4. Configuring proxies + JSON API...")

    proxy_lines = ""
    for p in proxies:
        proxy_lines += f"      - {p}\n"

    settings = f"""use_default_settings: true

server:
  secret_key: "changeme-generate-a-random-key"
  bind_address: "0.0.0.0"
  port: 8080
  limiter: false

search:
  safe_search: 0
  default_lang: "en"
  formats:
    - html
    - json

outgoing:
  request_timeout: 12.0
  max_request_timeout: 20.0
  pool_connections: 100
  pool_maxsize: 30
  proxies:
    all://:
{proxy_lines}
engines:
  - name: google
    engine: google
    shortcut: g
    disabled: false
    weight: 3
  - name: brave
    engine: brave
    shortcut: br
    disabled: false
    weight: 2
  - name: duckduckgo
    engine: duckduckgo
    shortcut: ddg
    disabled: false
    weight: 1
  - name: qwant
    engine: qwant
    shortcut: qw
    disabled: false
    weight: 1
  - name: startpage
    engine: startpage
    shortcut: sp
    disabled: false
    weight: 1
  - name: mojeek
    engine: mojeek
    shortcut: mj
    disabled: false
    weight: 1
  - name: bing
    engine: bing
    shortcut: bi
    disabled: false
    weight: 1
  - name: wikipedia
    engine: wikipedia
    disabled: true
"""

    # Write settings into container
    with open("/tmp/searxng_settings.yml", "w") as f:
        f.write(settings)
    run("docker cp /tmp/searxng_settings.yml searxng:/etc/searxng/settings.yml")

    # 5. Restart to apply
    print("\n5. Restarting SearXNG...")
    run("docker restart searxng")
    time.sleep(3)

    # 6. Test
    print("\n6. Testing...")
    import urllib.request
    try:
        resp = urllib.request.urlopen("http://localhost:8080/search?q=test&format=json", timeout=10)
        data = resp.read()
        print("    SearXNG is running with proxies!\n")
        print("    Now run: python3 search.py\n")
    except Exception as e:
        print(f"    SearXNG started but test failed: {e}")
        print("    Try: docker logs searxng")
        print("    Then run: python3 search.py anyway\n")


if __name__ == "__main__":
    main()
