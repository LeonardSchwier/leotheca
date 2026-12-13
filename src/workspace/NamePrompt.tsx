import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../i18n";

interface NamePromptProps {
  title: string;
  placeholder: string;
  initialValue?: string;
  submitLabel?: string;
  error: string | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

export function NamePrompt({
  title,
  placeholder,
  initialValue,
  submitLabel = "Create",
  error,
  onSubmit,
  onCancel,
}: NamePromptProps) {
  const [value, setValue] = useState(initialValue ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const trimmed = value.trim();
    if (trimmed) onSubmit(trimmed);
  };

  return (
    <div class="modal-overlay" onClick={onCancel}>
      <div class="modal name-prompt" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <input
          ref={inputRef}
          type="text"
          value={value}
          placeholder={placeholder}
          onInput={(e) => setValue((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") onCancel();
          }}
        />
        {error && <p class="name-prompt-error">{error}</p>}
        <div class="name-prompt-actions">
          <button onClick={onCancel}>{t("common.cancel")}</button>
          <button onClick={submit}>{submitLabel}</button>
        </div>
      </div>
    </div>
  );
}
