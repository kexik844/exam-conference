function formatPhone(digits) {
  if (!digits) return '';

  let phone = '8';
  if (digits.length > 1) phone += `(${digits.slice(1, 4)}`;
  if (digits.length > 4) phone += `)${digits.slice(4, 7)}`;
  if (digits.length > 7) phone += `-${digits.slice(7, 9)}`;
  if (digits.length > 9) phone += `-${digits.slice(9, 11)}`;
  return phone;
}

export function maskPhoneInput(event) {
  const input = event.currentTarget;
  const raw = input.value;
  const digits = raw.replace(/\D/g, '');
  const hasPrefix = /^[78]/.test(digits)
    && (digits.length !== 10 || /[()+]/.test(raw));
  const formatted = formatPhone(hasPrefix ? digits : digits && `8${digits}`);
  if (raw === formatted) return;

  const digitsBeforeCaret = raw.slice(0, input.selectionStart).replace(/\D/g, '').length;
  input.value = formatted;
  if (!digitsBeforeCaret) {
    input.setSelectionRange(0, 0);
    return;
  }

  const digitPositions = Array.from(formatted.matchAll(/[0-9]/g));
  const index = Math.min(digitsBeforeCaret + (hasPrefix ? 0 : 1), digitPositions.length) - 1;
  const caret = digitPositions[index].index + 1;
  input.setSelectionRange(caret, caret);
}
