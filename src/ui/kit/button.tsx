import type { ButtonHTMLAttributes, ComponentChildren, Ref } from 'preact';
import { Icon, type IconName } from './icon.tsx';

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'class' | 'className' | 'icon' | 'label' | 'ref' | 'size'>;

export interface ButtonProps extends Native {
  /** `primary` : un seul par écran. `quiet` : sans contour. */
  variant?: 'primary' | 'secondary' | 'quiet';
  danger?: boolean;
  /** Montre une attente et ignore les clics, sans perdre le focus. */
  busy?: boolean;
  icon?: IconName;
  iconEnd?: IconName;
  /** Prend toute la largeur. */
  wide?: boolean;
  ref?: Ref<HTMLButtonElement> | undefined;
  children: ComponentChildren;
}

const names = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export function Button({ variant = 'secondary', danger, busy, icon, iconEnd, wide, children, onClick, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} aria-busy={busy || undefined} aria-disabled={busy || undefined}
      class={names('btn', variant !== 'secondary' && `btn-${variant}`, danger && 'btn-danger', wide && 'btn-wide')}
      onClick={busy ? (e) => e.preventDefault() : onClick}>
      {icon && !busy && <Icon name={icon} />}{children}{iconEnd && <Icon name={iconEnd} />}
    </button>
  );
}

export interface IconButtonProps extends Omit<Native, 'aria-label' | 'title'> {
  icon: IconName;
  /** Nom de l'action : lu par les lecteurs d'écran et montré au survol. */
  label: string;
  variant?: 'primary' | 'secondary' | 'quiet';
  danger?: boolean;
  ref?: Ref<HTMLButtonElement> | undefined;
}

export function IconButton({ icon, label, variant = 'quiet', danger, ...rest }: IconButtonProps) {
  return (
    <button type="button" {...rest} aria-label={label} title={label}
      class={names('btn btn-icon', variant !== 'secondary' && `btn-${variant}`, danger && 'btn-danger')}>
      <Icon name={icon} />
    </button>
  );
}
