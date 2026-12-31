import type { ComponentChildren, Ref } from 'preact';
import { Icon, type IconName } from './icon.tsx';

/** Ligne cliquable. `end` reçoit des commandes, posées à côté du bouton et non dedans. */
export function ListRow({ title, meta, icon, selected = false, end, onSelect, buttonRef }: {
  title: ComponentChildren; meta?: ComponentChildren; /** Signe après le titre. */ icon?: ComponentChildren;
  selected?: boolean; end?: ComponentChildren; onSelect: () => void; buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div class="row-box" data-selected={selected || undefined}>
      <button type="button" class="row" aria-current={selected ? 'true' : undefined} onClick={onSelect} ref={buttonRef}>
        <span class="row-title"><span>{title}</span>{icon}</span>
        {meta && <span class="row-meta">{meta}</span>}
      </button>
      {end && <div class="row-end">{end}</div>}
    </div>
  );
}

/** Information courte. Avec `onRemove`, elle peut être retirée. */
export function Tag({ children, onRemove, removeLabel }: { children: ComponentChildren; onRemove?: () => void; removeLabel?: string }) {
  return (
    <span class="tag">
      {children}
      {onRemove && <button type="button" class="tag-remove" aria-label={removeLabel ?? 'Retirer'} onClick={onRemove}><Icon name="close" /></button>}
    </span>
  );
}

/** Message dans la page. Les annonces aux lecteurs d'écran passent par `announce`. */
export function Message({ tone = 'info', icon, title, action, children }: {
  tone?: 'info' | 'bad'; icon?: IconName; title?: string; action?: ComponentChildren; children?: ComponentChildren;
}) {
  return (
    <div class={`message ${tone}`}>
      <Icon name={icon ?? (tone === 'bad' ? 'alert' : 'info')} />
      <div class="message-text">{title && <strong>{title}</strong>}{children}</div>
      {action && <div class="message-action">{action}</div>}
    </div>
  );
}

export function EmptyState({ title, children, actions }: { title: string; children?: ComponentChildren; actions?: ComponentChildren }) {
  return (
    <div class="empty">
      <h2>{title}</h2>
      {children && <div class="empty-text">{children}</div>}
      {actions && <div class="empty-actions">{actions}</div>}
    </div>
  );
}
