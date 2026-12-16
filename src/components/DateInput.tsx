import { useEffect, useRef, useState, type ChangeEvent } from 'react';

const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isoToDisplayDate(iso: string): string {
  if (!ISO_DATE_RE.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function parseManualDateToIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let day = 0;
  let month = 0;
  let year = 0;

  const isoMatch = /^([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})$/.exec(trimmed);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    const ptMatch = /^([0-9]{1,2})[\/.-]([0-9]{1,2})[\/.-]([0-9]{4})$/.exec(trimmed);
    if (ptMatch) {
      day = Number(ptMatch[1]);
      month = Number(ptMatch[2]);
      year = Number(ptMatch[3]);
    } else {
      const compactMatch = /^([0-9]{2})([0-9]{2})([0-9]{4})$/.exec(trimmed);
      if (!compactMatch) return null;
      day = Number(compactMatch[1]);
      month = Number(compactMatch[2]);
      year = Number(compactMatch[3]);
    }
  }

  if (!isValidCalendarDate(year, month, day)) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function autoFormatTyping(prev: string, nextRaw: string): string {
  // Clean unsupported characters while allowing digits, '/', '-', '.'
  let cleaned = nextRaw.replace(/[^0-9/.-]/g, '').replace(/\/{2,}/g, '/');

  // If pasting a full ISO or compact 8-digit date, normalize immediately to DD/MM/AAAA
  const pastedIso = parseManualDateToIso(cleaned);
  if (pastedIso && (cleaned.length >= 8 || /^[0-9]{4}-/.test(cleaned))) {
    return isoToDisplayDate(pastedIso);
  }

  // Only auto-insert slashes when typing forward with digits/slashes
  const isAdding = cleaned.length > prev.length;
  if (isAdding && !cleaned.includes('-') && !cleaned.includes('.')) {
    if (/^[0-9]{2}$/.test(cleaned)) {
      cleaned = `${cleaned}/`;
    } else if (/^[0-9]{2}\/[0-9]{2}$/.test(cleaned)) {
      cleaned = `${cleaned}/`;
    }
  }

  return cleaned.slice(0, 10);
}

interface DateInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  required?: boolean;
  className?: string;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
}

export function DateInput({
  value,
  onChange,
  required = false,
  className = '',
  id,
  ariaLabel,
  placeholder = 'DD/MM/AAAA',
}: DateInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevPropValueRef = useRef<string>(value);
  const [text, setText] = useState<string>(() =>
    ISO_DATE_RE.test(value) ? isoToDisplayDate(value) : '',
  );
  const [blurred, setBlurred] = useState(false);

  // Sync external state resets / edits into the manual text display
  useEffect(() => {
    const prevProp = prevPropValueRef.current;
    prevPropValueRef.current = value;

    if (ISO_DATE_RE.test(value)) {
      if (parseManualDateToIso(text) !== value) {
        setText(isoToDisplayDate(value));
      }
      setBlurred(false);
    } else if (value === '' && prevProp !== '') {
      setText('');
      setBlurred(false);
    }
  }, [value]);

  // Keep native HTML5 constraint validation accurate for form submission
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const trimmed = text.trim();
    if (!trimmed) {
      el.setCustomValidity(required ? 'Introduza a data no formato DD/MM/AAAA.' : '');
    } else if (!parseManualDateToIso(trimmed)) {
      el.setCustomValidity('Data inválida. Use o formato DD/MM/AAAA (ex.: 16/12/2026).');
    } else {
      el.setCustomValidity('');
    }
  }, [text, required]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const formatted = autoFormatTyping(text, e.target.value);
    setText(formatted);
    setBlurred(false);

    const trimmed = formatted.trim();
    if (!trimmed) {
      onChange('');
      return;
    }

    const parsedIso = parseManualDateToIso(trimmed);
    if (parsedIso) {
      onChange(parsedIso);
    } else {
      // Keep non-ISO text in state so parent validation rejects incomplete/invalid dates
      onChange(trimmed);
    }
  };

  const handleBlur = () => {
    setBlurred(true);
    const trimmed = text.trim();
    if (!trimmed) return;
    const parsedIso = parseManualDateToIso(trimmed);
    if (parsedIso) {
      const normalized = isoToDisplayDate(parsedIso);
      setText(normalized);
      if (value !== parsedIso) {
        onChange(parsedIso);
      }
    }
  };

  const isInvalid = blurred && text.trim() !== '' && !parseManualDateToIso(text);

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        aria-label={ariaLabel}
        aria-invalid={isInvalid}
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        maxLength={10}
        className={`${className}${
          isInvalid
            ? ' !border-red-500 dark:!border-red-500 focus:!border-red-500 focus:!ring-red-500/20'
            : ''
        }`}
      />
      {isInvalid && (
        <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
          Use o formato DD/MM/AAAA
        </p>
      )}
    </div>
  );
}
