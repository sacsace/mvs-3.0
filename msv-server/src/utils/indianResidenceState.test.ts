import { indianResidenceState } from './indianResidenceState';

test('returns the residence state without the street or city', () => {
  expect(indianResidenceState('Main Road, Chennai, Tamil Nadu 600001')).toBe('Tamil Nadu');
  expect(indianResidenceState('Chennai 600001')).toBe('Tamil Nadu');
  expect(indianResidenceState('Main Road, New Delhi')).toBe('Delhi');
  expect(indianResidenceState('Main Road, Bengaluru, Karnataka')).toBe('Karnataka');
  expect(indianResidenceState('Unknown address')).toBe('');
  expect(indianResidenceState('Karnataka / Tamil Nadu')).toBe('');
});
