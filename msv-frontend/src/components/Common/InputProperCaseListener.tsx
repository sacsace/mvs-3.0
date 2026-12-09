import { useEffect } from 'react';
import { isTaxIdentifierInput } from '../../utils/taxIdentifiers';
import {
  setNativeInputValue,
  shouldApplyProperCaseToInput,
  toProperCaseInput,
} from '../../utils/textCase';

/**
 * 모든 text/textarea 입력 blur 시 단어별 첫 글자 대문자·나머지 소문자로 정규화.
 * (email/password/숫자/코드성 필드·댓글 입력 제외)
 */
export default function InputProperCaseListener() {
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const input = event.target;
      if (input instanceof HTMLInputElement && isTaxIdentifierInput(input)) {
        input.style.textTransform = 'uppercase';
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) {
        return;
      }
      if (target instanceof HTMLInputElement && isTaxIdentifierInput(target)) {
        const next = target.value.toUpperCase();
        if (!target.disabled && !target.readOnly && next !== target.value) {
          setNativeInputValue(target, next);
        }
        return;
      }
      if (!shouldApplyProperCaseToInput(target)) return;
      const next = toProperCaseInput(target.value);
      if (next === target.value) return;
      setNativeInputValue(target, next);
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
    };
  }, []);

  return null;
}
