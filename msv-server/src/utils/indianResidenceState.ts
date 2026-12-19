import { stateCodeFromAddress } from './indianProfessionalTax';

const stateNames = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];
const statePatterns = stateNames.map(name => ({ name, pattern: new RegExp(`\\b${name}\\b`, 'i') }));
const cityFallback: Record<string, string> = {
  '19': 'West Bengal', '24': 'Gujarat', '27': 'Maharashtra', '29': 'Karnataka',
  '32': 'Kerala', '33': 'Tamil Nadu', '36': 'Telangana', '37': 'Andhra Pradesh',
};

export function indianResidenceState(address: unknown): string {
  const text = String(address ?? '').replace(/\s+/g, ' ').trim();
  const states = statePatterns.filter(({ pattern }) => pattern.test(text));
  if (states.length === 1) return states[0].name;
  if (states.length > 1) return '';
  if (/\borissa\b/i.test(text)) return 'Odisha';
  return cityFallback[stateCodeFromAddress(text) ?? ''] ?? '';
}
