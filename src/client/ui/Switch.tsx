// Layer toggles (mockup .layer / .sw): a switch with a label and an optional count.
import type { ComponentChildren } from 'preact';

export interface SwitchProps {
  on: boolean;
  onChange: (on: boolean) => void;
  label: ComponentChildren;
  /** Swatch or glyph before the label (layer legend). */
  icon?: ComponentChildren;
  disabled?: boolean;
  title?: string;
}

export function Switch({ on, onChange, label, icon, disabled, title }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      class={['switch', on ? 'on' : '', disabled ? 'disabled' : ''].filter(Boolean).join(' ')}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!on)}
    >
      <span class="sw" aria-hidden="true" />
      {icon && <span class="switch-icon">{icon}</span>}
      <span class="switch-label">{label}</span>
    </button>
  );
}
