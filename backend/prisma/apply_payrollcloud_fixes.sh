#!/usr/bin/env bash
set -euo pipefail

# Run this script from the PayrollCloud repository root.
# It creates backups, patches Prisma, formats/generates the client,
# and prints the remaining frontend date-field step.

ROOT="$(pwd)"
SCHEMA="${ROOT}/prisma/schema.prisma"
SERVICE="${ROOT}/src/payroll/payroll.service.ts"
FRONTEND="${ROOT}/app/dashboard/page.tsx"

if [[ ! -f "$SCHEMA" ]]; then
  echo "ERROR: prisma/schema.prisma not found. Run this from the backend project root."
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "${ROOT}/.payrollcloud-backups/${STAMP}"
cp "$SCHEMA" "${ROOT}/.payrollcloud-backups/${STAMP}/schema.prisma"
[[ -f "$SERVICE" ]] && cp "$SERVICE" "${ROOT}/.payrollcloud-backups/${STAMP}/payroll.service.ts"
[[ -f "$FRONTEND" ]] && cp "$FRONTEND" "${ROOT}/.payrollcloud-backups/${STAMP}/page.tsx"

echo "Backups created in .payrollcloud-backups/${STAMP}"

python3 - "$SCHEMA" <<'PY'
from pathlib import Path
import re, sys

path = Path(sys.argv[1])
text = path.read_text()

if 'ruleSetId' in text and re.search(r'\bruleSet\s+\w+\??\s+@relation', text):
    print('Prisma schema already contains a ruleset relation; no schema patch needed.')
    raise SystemExit

model_match = re.search(r'model\s+(\w*Ruleset\w*)\s*\{', text, re.IGNORECASE)
if not model_match:
    print('ERROR: Could not find the ruleset model in schema.prisma.')
    print('Find the model containing province/version and add the relation manually.')
    raise SystemExit(2)

rules_model = model_match.group(1)
line_match = re.search(r'model\s+PayRunLine\s*\{', text)
if not line_match:
    print('ERROR: Could not find model PayRunLine.')
    raise SystemExit(2)

start = line_match.end()
next_model = re.search(r'\n\}\s*\n\s*model\s+', text[start:])
if not next_model:
    print('ERROR: Could not determine the end of model PayRunLine.')
    raise SystemExit(2)

end = start + next_model.start() + 2
block = text[line_match.start():end]

if re.search(r'^\s*ruleSetId\s+', block, re.MULTILINE):
    print('PayRunLine already has ruleSetId; no field patch needed.')
else:
    block = re.sub(
        r'(\n\s*employeeId\s+String\s*)',
        r'\1\n  ruleSetId                  String?',
        block,
        count=1,
    )

if not re.search(r'^\s*ruleSet\s+', block, re.MULTILINE):
    relation = f'\n  ruleSet    {rules_model}? @relation(fields: [ruleSetId], references: [id], onDelete: SetNull)'
    block = re.sub(r'(\n\s*employee\s+[^\n]+)', r'\1' + relation, block, count=1)

if 'ruleSetId' in block and not re.search(r'@@index\(\[ruleSetId\]\)', block):
    block = re.sub(r'(\n\s*@@index\(\[employeeId\]\))', r'\1\n\n  @@index([ruleSetId])', block, count=1)

text = text[:line_match.start()] + block + text[end:]

# Add reverse relation inside the ruleset model if absent.
rules_start = re.search(rf'model\s+{re.escape(rules_model)}\s*\{{', text)
if rules_start:
    body_start = rules_start.end()
    body_end_match = re.search(r'\n\}\s*\n\s*model\s+', text[body_start:])
    if body_end_match:
        body_end = body_start + body_end_match.start() + 2
        rules_block = text[rules_start.start():body_end]
        if not re.search(r'\bpayRunLines\s+PayRunLine\[\]', rules_block):
            rules_block = rules_block[:-2] + '\n  payRunLines PayRunLine[]\n}'
            text = text[:rules_start.start()] + rules_block + text[body_end:]

path.write_text(text)
print(f'Patched PayRunLine using ruleset model: {rules_model}')
PY

if [[ -f "$SERVICE" ]]; then
  if grep -q 'ruleSetId: rules.id' "$SERVICE" && grep -q 'ruleSet: true' "$SERVICE"; then
    echo "Payroll service already persists and includes ruleset metadata."
  else
    echo "WARNING: Review payroll.service.ts manually; required ruleset lines were not both detected."
  fi
else
  echo "WARNING: ${SERVICE} not found. Locate payroll.service.ts manually."
fi

npx prisma format
npx prisma migrate dev --name add_payrun_line_ruleset_relation
npx prisma generate

echo
cat <<'EOF'
Backend schema update complete.

Next frontend step:
1. Open the dashboard page, usually app/dashboard/page.tsx.
2. Search for "Period start".
3. Replace the existing date state/handlers with controlled <input type="date"> fields whose values are ISO strings (YYYY-MM-DD).
4. Ensure Apply uses the latest state values and sends periodStart, periodEnd, and payDate unchanged.
5. Restart frontend and backend.
6. Create and calculate a NEW pay run; old lines may still have a null ruleSetId.
EOF
