const identifierKeys = new Set([
  'businessnumber', 'businessregistrationnumber', 'businessregistrationno', 'customerbusinessnumber',
  'cin', 'cinnumber', 'gstin', 'gstnumber', 'gstno', 'gstins', 'gstnumbers',
  'companygstin', 'companygstnumber', 'customergstin', 'customergstnumbers',
  'buyergstin', 'sellergstin', 'fromgstin', 'togstin', 'issuergstnumbers',
  'pan', 'pannumber', 'panno', 'partnerpan',
]);

function isIdentifierKey(key: string): boolean {
  return identifierKeys.has(key.replace(/[_-]/g, '').toLowerCase());
}

/** Normalize only named identifier fields in a parsed API payload. */
export function uppercaseTaxIdentifiers(payload: unknown): void {
  const visit = (value: unknown, identifier = false): unknown => {
    if (typeof value === 'string') return identifier ? value.toUpperCase() : value;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        value[i] = visit(value[i], identifier);
      }
    } else if (value && Object.getPrototypeOf(value) === Object.prototype) {
      const fields = value as Record<string, unknown>;
      for (const key of Object.keys(fields)) {
        fields[key] = visit(fields[key], isIdentifierKey(key));
      }
    }
    return value;
  };
  visit(payload);
}

function isIdentifierLabel(label: string): boolean {
  const normalized = label.trim().toLowerCase()
    .replace(/^(?:buyer|seller|customer|company|supplier|from|to|고객|회사|공급자)\s+/, '')
    .replace(/\s*\*$/, '')
    .replace(/\s*\((?:optional|선택|required|필수)\)$/, '')
    .replace(/\s*을 입력하세요$/, '')
    .replace(/\s+\d+$/, '')
    .replace(/[\s.]/g, '');
  return isIdentifierKey(normalized) ||
    /^(?:gst|gst번호|pan번호|cin번호|사업자(?:등록)?번호)$/.test(normalized);
}

export function isTaxIdentifierInput(input: HTMLInputElement): boolean {
  if (!['text', 'search'].includes(input.type)) return false;
  const identifiers = [input.name, input.id].some((key) => isIdentifierKey(key.replace(/\[\d+\]$/, '')));
  if (identifiers) return true;
  const labelIds = input.getAttribute('aria-labelledby')?.split(/\s+/) || [];
  const labels = [
    input.getAttribute('aria-label'),
    input.placeholder,
    ...Array.from(input.labels || [], (label) => label.textContent),
    ...labelIds.map((id) => input.ownerDocument.getElementById(id)?.textContent),
  ];
  return labels.some((label) => label && isIdentifierLabel(label));
}
