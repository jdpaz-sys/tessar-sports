"use client";

import { CheckCircle2 } from "lucide-react";
import {
  type ChangeEvent,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  formatPeruPhoneDisplay,
  isLegacyGoPhoneCompatible,
  isValidPeruMobile,
  normalizePeruPhone,
  PERU_MOBILE_LENGTH,
  PERU_PHONE_ERROR_MESSAGE,
} from "@/webapp/lib/peruPhone";

export interface PeruPhoneInputProps {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (cleanDigits: string) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  legacyOriginal?: string | null;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  ariaLabel?: string;
  size?: "md" | "lg";
  className?: string;
}

function cursorFromDigitCount(formatted: string, targetDigits: number): number {
  if (targetDigits <= 0) {
    return 0;
  }
  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (formatted[i] >= "0" && formatted[i] <= "9") {
      seen += 1;
      if (seen >= targetDigits) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}

export function PeruPhoneInput({
  id,
  name,
  value,
  defaultValue,
  onChange,
  onBlur,
  legacyOriginal,
  required = false,
  disabled = false,
  placeholder = "987 654 321",
  error,
  hint,
  ariaLabel,
  size = "md",
  className = "",
}: PeruPhoneInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const feedbackId = `${inputId}-feedback`;

  const isControlled = value !== undefined;
  const [internalDigits, setInternalDigits] = useState<string>(() =>
    normalizePeruPhone(defaultValue)
  );
  const [touched, setTouched] = useState(false);
  const [hasUserEdited, setHasUserEdited] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const nextCursorRef = useRef<number | null>(null);

  const cleanDigits = isControlled
    ? normalizePeruPhone(value)
    : internalDigits;

  const legacyTrimmed = (legacyOriginal ?? "").trim();
  const isUnmodifiedLegacy =
    !hasUserEdited &&
    Boolean(legacyTrimmed) &&
    !isValidPeruMobile(legacyTrimmed) &&
    isLegacyGoPhoneCompatible(legacyTrimmed) &&
    cleanDigits === normalizePeruPhone(legacyTrimmed);

  const displayValue = isUnmodifiedLegacy
    ? legacyTrimmed
    : formatPeruPhoneDisplay(cleanDigits);

  useEffect(() => {
    if (nextCursorRef.current !== null && inputRef.current) {
      const pos = nextCursorRef.current;
      nextCursorRef.current = null;
      try {
        inputRef.current.setSelectionRange(pos, pos);
      } catch {
        // Ignora en navegadores que no soporten selección en type="tel"
      }
    }
  }, [displayValue]);

  const commitDigits = (nextClean: string, desiredDigitIndex?: number) => {
    setHasUserEdited(true);
    if (!isControlled) {
      setInternalDigits(nextClean);
    }
    const nextFormatted = formatPeruPhoneDisplay(nextClean);
    if (desiredDigitIndex !== undefined) {
      nextCursorRef.current = cursorFromDigitCount(
        nextFormatted,
        desiredDigitIndex
      );
    }
    onChange?.(nextClean);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const selStart = event.target.selectionStart ?? raw.length;
    const hadIntlPrefix =
      /^\s*\+?0051|^\s*\+51/.test(raw) ||
      (/^519\d{8}/.test(raw.replace(/\D+/g, "")) &&
        raw.replace(/\D+/g, "").length >= 11);

    const nextClean = normalizePeruPhone(raw);
    if (hadIntlPrefix) {
      commitDigits(nextClean, nextClean.length);
      return;
    }

    const digitsBeforeCursor = raw
      .slice(0, selStart)
      .replace(/\D+/g, "").length;
    commitDigits(
      nextClean,
      Math.min(digitsBeforeCursor, nextClean.length)
    );
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text");
    if (!pasted) {
      return;
    }
    event.preventDefault();
    const normalizedPaste = normalizePeruPhone(pasted);
    commitDigits(normalizedPaste, normalizedPaste.length);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Backspace" || isUnmodifiedLegacy) {
      return;
    }
    const el = event.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (
      start !== null &&
      end !== null &&
      start === end &&
      start > 0 &&
      displayValue[start - 1] === " "
    ) {
      event.preventDefault();
      const digitsBeforeSpace = displayValue
        .slice(0, start - 1)
        .replace(/\D+/g, "").length;
      if (digitsBeforeSpace > 0) {
        const nextClean =
          cleanDigits.slice(0, digitsBeforeSpace - 1) +
          cleanDigits.slice(digitsBeforeSpace);
        commitDigits(nextClean, digitsBeforeSpace - 1);
      }
    }
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    setTouched(true);
    onBlur?.(event);
  };

  const isCompleteValid = isValidPeruMobile(cleanDigits);
  const startsWithInvalidDigit =
    !isUnmodifiedLegacy && cleanDigits.length > 0 && cleanDigits[0] !== "9";
  const isIncompleteOnBlur =
    !isUnmodifiedLegacy &&
    touched &&
    cleanDigits.length > 0 &&
    cleanDigits.length < PERU_MOBILE_LENGTH;

  const inlineValidationError =
    error ||
    (startsWithInvalidDigit || isIncompleteOnBlur
      ? PERU_PHONE_ERROR_MESSAGE
      : null);

  const heightCls = size === "lg" ? "min-h-12" : "min-h-11";
  const borderCls = inlineValidationError
    ? "border-[#DC2626] bg-white focus-within:border-[#DC2626] focus-within:ring-2 focus-within:ring-[#DC2626]/20"
    : isCompleteValid
      ? "border-[#16A34A]/55 bg-white focus-within:border-[#124696] focus-within:ring-2 focus-within:ring-[#124696]/25"
      : "border-slate-200/90 bg-[#F8FAFC] focus-within:border-[#124696] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#124696]/25";

  return (
    <div className={className}>
      {name && (
        <input
          type="hidden"
          name={name}
          value={isUnmodifiedLegacy ? legacyTrimmed : cleanDigits}
        />
      )}

      <div
        className={`flex ${heightCls} w-full items-stretch overflow-hidden rounded-xl border transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${borderCls} ${
          disabled ? "cursor-not-allowed opacity-60" : ""
        }`}
      >
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-1.5 border-r border-slate-200/80 bg-slate-100/85 px-3 text-xs font-bold tracking-tight text-[#0B2239] tabular-nums select-none"
        >
          <span className="rounded bg-white px-1 py-0.5 text-[10px] leading-none font-extrabold text-slate-600 ring-1 ring-slate-200/90">
            PE
          </span>
          <span>+51</span>
        </span>

        <input
          ref={inputRef}
          id={inputId}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={20}
          required={required}
          disabled={disabled}
          value={displayValue}
          onChange={handleChange}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={Boolean(inlineValidationError)}
          aria-describedby={
            inlineValidationError || hint || isUnmodifiedLegacy
              ? feedbackId
              : undefined
          }
          className="min-w-0 flex-1 bg-transparent px-3 text-base font-semibold tracking-wide text-[#0B2239] tabular-nums placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed sm:text-sm"
        />

        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-1 pr-3 text-[11px] font-semibold tabular-nums select-none"
        >
          {isCompleteValid ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[#16A34A]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>9/9</span>
            </span>
          ) : cleanDigits.length > 0 && !isUnmodifiedLegacy ? (
            <span
              className={`rounded-md px-1.5 py-0.5 ${
                startsWithInvalidDigit
                  ? "bg-red-50 text-[#DC2626]"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {cleanDigits.length}/{PERU_MOBILE_LENGTH}
            </span>
          ) : null}
        </span>
      </div>

      {inlineValidationError ? (
        <p
          id={feedbackId}
          role="alert"
          className="mt-1.5 text-xs font-medium text-[#DC2626]"
        >
          {inlineValidationError}
        </p>
      ) : isUnmodifiedLegacy ? (
        <p id={feedbackId} className="mt-1 text-xs text-slate-600">
          Número registrado actualmente. Al editarlo se aplicará formato celular de 9 dígitos.
        </p>
      ) : hint ? (
        <p id={feedbackId} className="mt-1 text-xs text-slate-600">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
