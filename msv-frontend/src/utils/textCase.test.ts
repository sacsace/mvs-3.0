import { formatEnglishProseCase } from './textCase';

test('corrects sentence initials and the first-person pronoun while preserving acronyms and names', () => {
  expect(formatEnglishProseCase('has it been paid, Or do i need to ask Sam? please check the GST invoice.'))
    .toBe('Has it been paid, or do I need to ask Sam? Please check the GST invoice.');
  expect(formatEnglishProseCase('확인해 주세요. send it to May at HR@example.test.'))
    .toBe('확인해 주세요. Send it to May at HR@example.test.');
});
