import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import './SelectField.css';

type Option = { value: string; label: string; group?: string };
type Props = {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

export function SelectField({ label, value, options, onChange, disabled, className }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef({ text: '', time: 0 });
  const [activeValue, setActiveValue] = useState<string | null>(null);
  const open = activeValue !== null && !disabled && options.length > 0;
  const active = Math.max(0, options.findIndex(option => option.value === activeValue));
  const selected = options.find(option => option.value === value) ?? options[0];
  const groups = new Map<string | undefined, Option[]>();
  for (const option of options) {
    const members = groups.get(option.group);
    if (members) members.push(option);
    else groups.set(option.group, [option]);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const popup = list.current;
    if (!button || !popup) return;

    function position() {
      if (!button || !popup) return;
      const anchor = button.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      const inset = 8;
      const gap = 6;
      const width = Math.min(Math.max(anchor.width, 176), viewportWidth - 2 * inset);
      popup.style.width = `${width}px`;
      popup.style.left = `${Math.max(inset, Math.min(anchor.left, viewportWidth - width - inset))}px`;
      const below = viewportHeight - anchor.bottom - gap - inset;
      const above = anchor.top - gap - inset;
      const desiredHeight = Math.min(popup.scrollHeight + 2, 288);
      const opensAbove = below < desiredHeight && above > below;
      popup.style.maxHeight = `${Math.max(0, Math.min(desiredHeight, opensAbove ? above : below))}px`;
      popup.style.top = opensAbove ? 'auto' : `${anchor.bottom + gap}px`;
      popup.style.bottom = opensAbove ? `${viewportHeight - anchor.top + gap}px` : 'auto';
      popup.style.visibility = 'visible';
    }

    position();
    const observer = new ResizeObserver(position);
    observer.observe(button);
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setActiveValue(null);
    });
    visibility.observe(button);
    function trackScroll(event: Event) {
      if (event.target !== popup) position();
    }
    window.addEventListener('resize', position);
    window.addEventListener('scroll', trackScroll, true);
    return () => {
      observer.disconnect();
      visibility.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', trackScroll, true);
    };
  }, [open, options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    const popup = list.current;
    const item = popup?.querySelector('[data-active]');
    if (!popup || !item) return;
    const itemRect = item.getBoundingClientRect();
    const listRect = popup.getBoundingClientRect();
    if (itemRect.top < listRect.top) popup.scrollTop -= listRect.top - itemRect.top + 4;
    else if (itemRect.bottom > listRect.bottom) popup.scrollTop += itemRect.bottom - listRect.bottom + 4;
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !list.current?.contains(target)) setActiveValue(null);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function choose(option: Option) {
    setActiveValue(null);
    onChange(option.value);
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!options.length || event.nativeEvent.isComposing) return;
    const selectedIndex = options.indexOf(selected);
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = open ? Math.min(active + 1, options.length - 1) : selectedIndex;
        break;
      case 'ArrowUp':
        next = open ? Math.max(active - 1, 0) : selectedIndex;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = options.length - 1;
        break;
      case 'Enter':
      case ' ':
        if (!open) return;
        event.preventDefault();
        choose(options[active]);
        return;
      case 'Escape':
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        setActiveValue(null);
        return;
      default: {
        if (event.key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey) return;
        const now = Date.now();
        const key = event.key.toLocaleLowerCase();
        const prefix = now - search.current.time < 500 ? search.current.text + key : key;
        search.current = { text: prefix, time: now };
        next = options.findIndex(option => option.label.toLocaleLowerCase().startsWith(prefix));
        if (next < 0) return;
      }
    }
    event.preventDefault();
    setActiveValue(options[next].value);
  }

  return (
    <div className={className ? `select-field ${className}` : 'select-field'}>
      <label
        className="select-field__label"
        htmlFor={id}
        id={id + '-label'}
      >
        {label}
      </label>
      <button
        className="select-field__trigger"
        id={id}
        type="button"
        role="combobox"
        ref={trigger}
        disabled={disabled || !selected}
        aria-labelledby={id + '-label'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id + '-list' : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setActiveValue(open ? null : (selected?.value ?? null));
        }}
        onKeyDown={handleKey}
        onBlur={() => setActiveValue(null)}
      >
        <span className="select-field__value">{selected?.label}</span>
        <span
          className="select-field__chevron"
          aria-hidden="true"
        />
      </button>
      {open && createPortal(
        <div
          className="select-field__popup"
          ref={list}
          id={id + '-list'}
          role="listbox"
          aria-labelledby={id + '-label'}
          onMouseDown={event => event.preventDefault()}
        >
          {Array.from(groups, ([group, members]) => (
            <div
              key={group ?? ''}
              role={group ? 'group' : 'presentation'}
              aria-label={group}
            >
              {group && <div className="select-field__group">{group}</div>}
              {members.map(option => {
                const index = options.indexOf(option);
                const checked = option === selected;
                return (
                  <div
                    key={option.value}
                    id={id + '-' + index}
                    role="option"
                    aria-selected={checked}
                    data-active={active === index ? '' : undefined}
                    onClick={() => choose(option)}
                  >
                    <span>{option.label}</span>
                    {checked && <span aria-hidden="true">✓</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>,
        document.fullscreenElement ?? document.body,
      )}
    </div>
  );
}
