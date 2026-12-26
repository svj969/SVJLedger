import { Check, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface InlineAddOptionButtonProps {
  title: string;
  placeholder: string;
  onAdd: (value: string) => void;
  className?: string;
  buttonSize?: 'sm' | 'md';
}

/**
 * Compact '+' button placed next to dropdowns so users can add new
 * Categories, Organizations, Use Cases, or Suppliers inline without native prompts.
 */
export function InlineAddOptionButton({
  title,
  placeholder,
  onAdd,
  className = '',
  buttonSize = 'md',
}: InlineAddOptionButtonProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setValue('');
    setOpen(false);
  };

  const sizeClass = buttonSize === 'sm' ? 'h-7 w-7 rounded-md' : 'h-[38px] w-[38px] rounded-xl';

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={title}
        aria-label={title}
        className={`inline-flex items-center justify-center border border-slate-200 bg-slate-50 text-[#0f1e36] transition-colors hover:border-[#0f1e36] hover:bg-[#c4f934] dark:border-slate-700 dark:bg-slate-800 dark:text-[#c4f934] dark:hover:border-[#c4f934] dark:hover:bg-[#c4f934] dark:hover:text-[#0f1e36] ${sizeClass}`}
      >
        <Plus className={buttonSize === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#0f1e36] dark:text-white">{title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cancel"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  submit();
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
              placeholder={placeholder}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0f1e36] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              onClick={submit}
              disabled={!value.trim()}
              aria-label="Save new option"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0f1e36] text-[#c4f934] disabled:opacity-40 dark:bg-[#c4f934] dark:text-[#0f1e36]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
