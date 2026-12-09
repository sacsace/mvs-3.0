import { isTaxIdentifierInput, uppercaseTaxIdentifiers } from './taxIdentifiers';

test('uppercases nested business identifiers and GST lists without changing other fields', () => {
  const payload = {
    data: [{
      customer: { name: 'Auronix Tech', business_number: 'U26109ka2025ftc205950' },
      gst_numbers: ['29aabcd1234e1z5', { gst_number: '27bbcde2345f1z1' }],
      buyerGstin: '29aabcd1234e1z5',
      meta: { partnerPan: 'aabcd1234e', remarks: 'keep this text' },
      items: [{ pan: 'bbcde2345f' }],
    }],
  };
  uppercaseTaxIdentifiers(payload);
  expect(payload.data[0]).toEqual({
    customer: { name: 'Auronix Tech', business_number: 'U26109KA2025FTC205950' },
    gst_numbers: ['29AABCD1234E1Z5', { gst_number: '27BBCDE2345F1Z1' }],
    buyerGstin: '29AABCD1234E1Z5',
    meta: { partnerPan: 'AABCD1234E', remarks: 'keep this text' },
    items: [{ pan: 'BBCDE2345F' }],
  });
});

test('recognizes named and labeled identifier inputs while excluding GST amounts', () => {
  const input = document.createElement('input');
  input.name = 'gstNumbers[0]';
  expect(isTaxIdentifierInput(input)).toBe(true);
  input.name = '';
  input.setAttribute('aria-label', '사업자등록번호 *');
  expect(isTaxIdentifierInput(input)).toBe(true);
  input.setAttribute('aria-label', 'GST %');
  expect(isTaxIdentifierInput(input)).toBe(false);
});
