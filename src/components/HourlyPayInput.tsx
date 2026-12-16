"use client";

import {
  buildHourlyPayValue,
  extractHourlyPayDigits,
  sanitizeHourlyPayInput,
} from "@/lib/hourly-pay-input";

type HourlyPayInputProps = {
  id: string;
  /** 保存形式の文字列(例: "2000円", "1800円〜")。既存の自由入力データも受け付ける */
  value: string;
  onChange: (next: string) => void;
  /** 右側に固定表示する単位("円" / "円〜") */
  suffix: string;
  inputClassName: string;
  placeholder?: string;
  required?: boolean;
};

export function HourlyPayInput({
  id,
  value,
  onChange,
  suffix,
  inputClassName,
  placeholder,
  required,
}: HourlyPayInputProps) {
  const digits = extractHourlyPayDigits(value);

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        value={digits}
        onChange={(event) =>
          onChange(
            buildHourlyPayValue(sanitizeHourlyPayInput(event.target.value), suffix),
          )
        }
        className={`${inputClassName} ${suffix.length > 1 ? "pr-16" : "pr-12"}`}
        placeholder={placeholder}
        // 既存データ(数字以外の文言のみ等)は未編集なら保持するため、保存値がある間は必須扱いにしない
        required={required && !value.trim()}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-4 flex select-none items-center text-base font-medium text-charcoal/70"
      >
        {suffix}
      </span>
    </div>
  );
}
