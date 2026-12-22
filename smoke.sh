#!/bin/bash
# Local funnel-shape smoke test for exotic-eats-dumas server.js
cd "$(dirname "$0")"
export PORT=8093 BREVO_API_KEY=
node server.js > /tmp/ee_local.log 2>&1 &
SRV=$!
sleep 0.9
echo "== healthz"; curl -s localhost:8093/healthz; echo
echo "== / title"; curl -s localhost:8093/ | grep -o '<title>[^<]*' | head -1
for pg in services catering private-dining contact privacy thanks; do
  echo "== /$pg"; curl -s -o /dev/null -w '%{http_code} ' localhost:8093/$pg; curl -s localhost:8093/$pg | grep -o '<title>[^<]*' | head -1
done
echo "== utm GET"; curl -s -o /dev/null -w '%{http_code}\n' 'localhost:8093/?utm_content=smoke-utm'
echo "== /open"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type} size=%{size_download}\n' 'localhost:8093/open?t=local-smoke'
echo "== index.html 301"; curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' localhost:8093/index.html
echo "== style.css"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type}\n' localhost:8093/style.css
echo "== og.png"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type} size=%{size_download}\n' localhost:8093/og.png
echo "== x-robots header"; curl -s -I localhost:8093/ | grep -i x-robots
echo "== 404 body code"; curl -s -o /dev/null -w '%{http_code}\n' localhost:8093/nope
echo "== POST contact (no key -> 502 + CONTACT logged)"; curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8093/contact --data-urlencode 'name=Smoke Test' --data-urlencode 'email=smoke@example.com' --data-urlencode 'message=Local shape probe.' --data-urlencode 'purpose=Catering request'
echo "== POST contact missing fields -> 400"; curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8093/contact --data-urlencode 'name=OnlyName'
echo "== funnel log lines"
grep -E '^(OPEN|CLICK|CONTACT|MAILERR|listening) ' /tmp/ee_local.log
sleep 0.2
kill $SRV 2>/dev/null
wait $SRV 2>/dev/null
echo "SMOKE-DONE"
