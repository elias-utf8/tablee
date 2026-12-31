import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconButton } from './button.tsx';
import { useFocusReturn } from './focus.ts';

/**
 * Contenu d'inspecteur : titre, commandes, fermeture. Échap ferme quand le focus est
 * dedans ; l'événement est alors marqué `defaultPrevented`.
 */
export function Panel({ title, subtitle, actions, onClose, closeLabel = 'Fermer', autoFocus = false, children }: {
  title: string; subtitle?: ComponentChildren; /** Commandes à gauche de la croix. */ actions?: ComponentChildren;
  onClose?: (() => void) | undefined; closeLabel?: string;
  /** Place le focus sur le titre à l'ouverture. */ autoFocus?: boolean; children: ComponentChildren;
}) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useFocusReturn(true, root);
  useEffect(() => { if (autoFocus) heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <section class="panel" ref={root} aria-labelledby={id} onKeyDown={(e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !onClose) return;
      e.preventDefault();
      onClose();
    }}>
      <header class="panel-head">
        <div class="panel-title">
          <h2 id={id} ref={heading} tabindex={-1}>{title}</h2>
          {subtitle && <p class="muted">{subtitle}</p>}
        </div>
        <div class="panel-actions">
          {actions}
          {onClose && <IconButton icon="close" label={closeLabel} onClick={onClose} />}
        </div>
      </header>
      {children}
    </section>
  );
}

export function PanelSection({ title, action, children }: { title?: string; action?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="panel-section">
      {(title || action) && <div class="section-head">{title && <h3>{title}</h3>}{action}</div>}
      {children}
    </section>
  );
}

/** Dialogue modal. Échap et un clic à côté appellent `onClose`. */
export function Dialog({ open, title, onClose, actions, children }: {
  open: boolean; title: string; onClose: () => void;
  /** Boutons. Le premier reçoit le focus : y mettre l'action sans risque. */
  actions: ComponentChildren; children?: ComponentChildren;
}) {
  const el = useRef<HTMLDialogElement>(null);
  const id = useId();
  useFocusReturn(open, el);
  useLayoutEffect(() => {
    const dialog = el.current;
    if (!open || !dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('.dialog-actions button')?.focus();
    return () => dialog.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={el} class="dialog" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog-body">
        <h2 id={id}>{title}</h2>
        {children && <div class="dialog-text">{children}</div>}
        <div class="dialog-actions">{actions}</div>
      </div>
    </dialog>
  );
}

/**
 * Feuille du bas, sur téléphone. Non modale : le plan reste visible et utilisable au-dessus.
 * La poignée se tire au doigt, et s'active au clavier.
 */
export function Sheet({ label, onClose, onResize, children }: {
  label: string; onClose: () => void;
  /** Hauteur couverte en pixels, à donner à `PlanView` dans `insets.bottom`. */
  onResize?: (height: number) => void; children: ComponentChildren;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const [pull, setPull] = useState<{ pointer: number; from: number; by: number }>();
  useFocusReturn(true, root);
  useLayoutEffect(() => {
    const el = root.current!;
    const tell = () => onResize?.(el.offsetHeight);
    tell();
    const observer = new ResizeObserver(tell);
    observer.observe(el);
    return () => { observer.disconnect(); onResize?.(0); };
  }, []);
  const release = () => {
    const by = pull?.by ?? 0;
    setPull(undefined);
    if (by < -40) setTall(true);
    else if (by > 40) { if (tall && by < 220) setTall(false); else onClose(); }
  };
  const moved = useRef(false);
  return (
    <div class={`sheet${tall ? ' tall' : ''}${pull ? ' pulled' : ''}`} ref={root} role="region" aria-label={label} data-toast-avoid
      style={{ translate: pull ? `0 ${Math.max(0, pull.by)}px` : '' }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onClose(); } }}>
      <button type="button" class="sheet-handle" aria-expanded={tall} aria-label={tall ? 'Réduire le panneau' : 'Agrandir le panneau'}
        onClick={() => { if (!moved.current) setTall(!tall); }}
        onPointerDown={(e) => { moved.current = false; e.currentTarget.setPointerCapture(e.pointerId); setPull({ pointer: e.pointerId, from: e.clientY, by: 0 }); }}
        onPointerMove={(e) => {
          if (pull?.pointer !== e.pointerId) return;
          const by = e.clientY - pull.from;
          if (Math.abs(by) > 6) moved.current = true;
          setPull({ ...pull, by });
        }}
        onPointerUp={release} onPointerCancel={() => setPull(undefined)} />
      <div class="sheet-body">{children}</div>
    </div>
  );
}
