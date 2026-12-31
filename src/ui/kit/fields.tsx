import type { ComponentChildren, Ref } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconButton } from './button.tsx';
import type { Option } from './choices.tsx';
import { formatNumber, numberError, parseList, parseNumber, saysList } from './number.ts';

interface FieldLook {
  label: string;
  /** Aide permanente sous le champ. */
  help?: string | undefined;
  error?: string | undefined;
  /** Libellé lu mais pas montré. */
  hideLabel?: boolean;
  /** Libellé à gauche du champ. */
  inline?: boolean;
}
export interface FieldIds { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined }

/** Habille un champ qui n'existe pas dans le kit : libellé, aide et erreur reliés. */
export function Field({ label, help, error, hideLabel, inline, children }: FieldLook & { children: (ids: FieldIds) => ComponentChildren }) {
  const id = useId();
  const about = [help && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined;
  return (
    <div class={`field${inline ? ' inline' : ''}`}>
      <label class={hideLabel ? 'visually-hidden' : 'label'} for={id}>{label}</label>
      <div class="field-body">
        {children({ id, 'aria-describedby': about, 'aria-invalid': error ? true : undefined })}
        {help && <p class="help" id={`${id}-h`}>{help}</p>}
        {/* Toujours présente, pour que l'erreur soit annoncée quand elle arrive. */}
        <p class="error" id={`${id}-e`} aria-live="polite">{error}</p>
      </div>
    </div>
  );
}
const lookOf = ({ label, help, error, hideLabel, inline }: FieldLook): FieldLook => ({
  label, help, error, ...(hideLabel && { hideLabel }), ...(inline && { inline }),
});

type TextElement = HTMLInputElement | HTMLTextAreaElement;
export interface TextInputProps extends FieldLook {
  value: string;
  onChange: (value: string) => void;
  /** À la sortie du champ. */
  onBlur?: (() => void) | undefined;
  /** Entrée. Sur plusieurs lignes, Maj+Entrée va à la ligne. */
  onEnter?: (() => void) | undefined;
  placeholder?: string | undefined;
  /** Champ haut qui grandit avec le texte. */
  multiline?: boolean;
  disabled?: boolean;
  inputMode?: 'text' | 'numeric' | 'decimal';
  inputRef?: Ref<TextElement>;
  /** Commande posée dans le champ, à droite. */
  end?: ComponentChildren;
}

const grows = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

export function TextInput(props: TextInputProps) {
  const { value, onChange, onBlur, onEnter, placeholder, multiline, disabled, inputMode, inputRef, end } = props;
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el || grows) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  const setRef = (el: TextElement | null) => {
    if (multiline) area.current = el as HTMLTextAreaElement | null;
    if (typeof inputRef === 'function') inputRef(el);
    else if (inputRef) inputRef.current = el;
  };
  const shared = {
    class: 'input', value, placeholder, disabled, ref: setRef, onBlur,
    onInput: (e: { currentTarget: TextElement }) => onChange(e.currentTarget.value),
    onKeyDown: onEnter && ((e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      onEnter();
    }),
  };
  return (
    <Field {...lookOf(props)}>
      {(ids) => {
        const input = multiline ? <textarea rows={1} {...shared} {...ids} /> : <input type="text" inputMode={inputMode} {...shared} {...ids} />;
        return end ? <div class="input-end">{input}{end}</div> : input;
      }}
    </Field>
  );
}

/** Garde à l'écran une valeur refusée, avec la raison. `onChange` ne reçoit que des valeurs valables. */
export function NumberInput({ value, onChange, min, max, integer = true, ...look }: Omit<FieldLook, 'error'> & {
  value: number | undefined; onChange: (value: number | undefined) => void;
  min?: number; max?: number; integer?: boolean; placeholder?: string; disabled?: boolean;
}) {
  const show = (v: number | undefined) => (v === undefined ? '' : formatNumber(v));
  const [text, setText] = useState(show(value));
  const seen = useRef(value);
  let shown = text;
  // `value` a changé sans que ce champ l'ait demandé : montrer la nouvelle valeur.
  if (seen.current !== value && parseNumber(text) !== value) { shown = show(value); setText(shown); }
  seen.current = value;
  const error = numberError(shown, { min, max, integer });
  return (
    <TextInput {...look} value={shown} error={error} inputMode={integer ? 'numeric' : 'decimal'} onChange={(next) => {
      setText(next);
      if (numberError(next, { min, max, integer })) return;
      const n = parseNumber(next);
      if (n !== value) onChange(n);
    }} />
  );
}

/** Liste séparée par des virgules. Le texte tapé reste tel quel, sauf si la liste change ailleurs. */
export function ListInput({ value, onChange, ...look }: FieldLook & {
  value: readonly string[]; onChange: (value: string[]) => void; placeholder?: string; disabled?: boolean;
}) {
  const [text, setText] = useState(value.join(', '));
  const seen = useRef(value);
  let shown = text;
  if (seen.current !== value && !saysList(text, value)) { shown = value.join(', '); setText(shown); }
  seen.current = value;
  return (
    <TextInput {...look} value={shown} onChange={(next) => {
      setText(next);
      if (!saysList(next, value)) onChange(parseList(next));
    }} />
  );
}

export interface ChoiceProps<T> extends FieldLook {
  value: T | undefined;
  options: readonly Option<T>[];
  /** Texte du choix vide. Sans lui, un choix est obligatoire. */
  empty?: string;
  disabled?: boolean;
  onChange: (value: T | undefined) => void;
}
/** Liste déroulante native. Une valeur hors liste, venue d'un fichier, reste visible. */
export function Choice<T extends string | number>({ value, options, empty, disabled, onChange, ...look }: ChoiceProps<T>) {
  const all: readonly Option<T>[] = value === undefined || options.some(([v]) => v === value)
    ? options : [...options, [value, typeof value === 'number' ? formatNumber(value) : value]];
  const selected = all.findIndex(([v]) => v === value);
  return (
    <Field {...look}>
      {(ids) => (
        <span class="select">
          <select {...ids} disabled={disabled} value={String(selected)} onChange={(e) => onChange(all[Number(e.currentTarget.value)]?.[0])}>
            {(empty !== undefined || selected < 0) && <option value="-1">{empty ?? 'Choisir'}</option>}
            {all.map(([v, text], i) => <option key={v} value={String(i)}>{text}</option>)}
          </select>
        </span>
      )}
    </Field>
  );
}

export function Check({ label, checked, disabled, help, onChange }: {
  label: ComponentChildren; checked: boolean; disabled?: boolean; help?: string; onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div class="check-block">
      <label class="check">
        <input type="checkbox" checked={checked} disabled={disabled} aria-describedby={help ? id : undefined}
          onChange={(e) => onChange(e.currentTarget.checked)} />
        <span>{label}</span>
      </label>
      {help && <p class="help" id={id}>{help}</p>}
    </div>
  );
}

/** `format` : dire la valeur en mots, par exemple « Important ». */
export function Slider({ label, value, min = 0, max, step = 1, disabled, format = formatNumber, onChange }: {
  label: string; value: number; min?: number; max: number; step?: number; disabled?: boolean;
  format?: (value: number) => string; onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div class="slider">
      <label for={id}>{label}</label>
      <output for={id}>{format(value)}</output>
      <input id={id} type="range" min={min} max={Math.max(max, value)} step={step} value={value} disabled={disabled}
        aria-valuetext={format(value)} onInput={(e) => onChange(e.currentTarget.valueAsNumber)} />
    </div>
  );
}

export function Stepper({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  return (
    <div class="stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <IconButton icon="minus" variant="secondary" label={`Moins : ${label}`} aria-disabled={value <= min || undefined}
        onClick={() => { if (value > min) onChange(value - 1); }} />
      <output aria-live="polite">{value}</output>
      <IconButton icon="plus" variant="secondary" label={`Plus : ${label}`} aria-disabled={value >= max || undefined}
        onClick={() => { if (value < max) onChange(value + 1); }} />
    </div>
  );
}
