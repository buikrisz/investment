"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type SelectOption = { value: string; label: string };

type StyledSelectProps = {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  prefix?: ReactNode;
  placeholder?: string;
  disabled?: boolean;
};

export default function StyledSelect({ value, options, onChange, ariaLabel, className = "", prefix, placeholder, disabled = false }: StyledSelectProps) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, options.findIndex((option) => option.value === value)));
  const rootRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  useEffect(() => {
    if (open) setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
  }, [open, selectedIndex]);

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setActiveIndex(index);
    setOpen(false);
  }

  function openMenu() {
    const bounds = rootRef.current?.getBoundingClientRect();
    const dialog = rootRef.current?.closest(".modal-card");
    const bottom = dialog ? dialog.getBoundingClientRect().bottom - 18 : window.innerHeight - 12;
    setOpenUp(Boolean(bounds && bottom - bounds.bottom < 270 && bounds.top > 270));
    setOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options.length) return;
      if (!open) {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
        openMenu();
      } else {
        const direction = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((index) => (index + direction + options.length) % options.length);
      }
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      if (!options.length) return;
      event.preventDefault();
      openMenu();
      setActiveIndex(event.key === "Home" ? 0 : options.length - 1);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(activeIndex);
      else {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
        openMenu();
      }
    }
  }

  return <div ref={rootRef} className={`select-control ${open ? "select-open" : ""} ${openUp ? "select-open-up" : ""} ${className}`}>
    <button type="button" className="select-trigger" role="combobox" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-listbox`} aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined} disabled={disabled} onClick={() => { if (open) setOpen(false); else openMenu(); }} onBlur={(event) => { if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={handleKeyDown}>
      {prefix && <span className="select-prefix">{prefix}</span>}
      <span className="select-value">{selected?.label ?? placeholder ?? "Válassz…"}</span>
      <svg className="select-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
    </button>
    {open && <div className="select-menu" id={`${id}-listbox`} role="listbox" aria-label={ariaLabel}>{options.map((option, index) => <div id={`${id}-option-${index}`} key={`${option.value}-${index}`} role="option" aria-selected={value === option.value} className={`select-option ${value === option.value ? "selected" : ""} ${activeIndex === index ? "active" : ""}`} onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); choose(index); }}>{option.label}{value === option.value && <span aria-hidden="true">✓</span>}</div>)}</div>}
  </div>;
}
