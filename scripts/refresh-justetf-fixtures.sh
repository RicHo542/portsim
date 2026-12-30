#!/usr/bin/env bash
# Re-download the saved justETF profile pages used by the parser fixture tests.
# Run this only after intentionally reviewing a justETF page/structure change,
# then inspect and commit the updated testdata files.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${ROOT}/services/api/internal/etf/testdata"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
ISINS=("IE00B4L5Y983" "IE00BK5BQT80" "IE00BKM4GZ66" "DE0002635307")

mkdir -p "${OUT}"
for isin in "${ISINS[@]}"; do
  tmp="$(mktemp)"
  curl -fsSL -A "${UA}" -o "${tmp}" "https://www.justetf.com/en/etf-profile.html?isin=${isin}"
  if ! grep -q 'data-testid="etf-holdings_countries_row"' "${tmp}"; then
    rm -f "${tmp}"
    echo "refusing to save ${isin}: downloaded page has no holdings table" >&2
    exit 1
  fi
  gzip -9 -c "${tmp}" > "${OUT}/${isin}.html.gz"
  rm -f "${tmp}"
  echo "updated ${OUT}/${isin}.html.gz"
done
