import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Button, IconButton } from './button.tsx';

export interface ToastInput {
  text: string;
  /** Par exemple « Annuler ». Un message avec action reste jusqu'à ce qu'on le ferme. */
  action?: { label: string; onSelect: () => void };
  /** Durée en millisecondes, `Infinity` pour le garder. */
  duration?: number;
}
interface Shown extends ToastInput { id: number }

let show: ((toast: Shown | undefined) => void) | undefined;
let say: ((text: string) => void) | undefined;
let count = 0;

/** Affiche un message bref. Le nouveau remplace l'ancien. Il est aussi annoncé. */
export function toast(input: ToastInput): void { show?.({ ...input, id: ++count }); announce(input.text); }
export function dismissToast(): void { show?.(undefined); }
/** Annonce aux lecteurs d'écran, sans rien montrer. */
export function announce(text: string): void { say?.(text); }

/**
 * À placer une seule fois, à la racine : la zone d'annonce doit exister avant le premier
 * message. Un message se pose au-dessus de tout élément marqué `data-toast-avoid`, au milieu de
 * celui marqué `data-toast-zone` s'il y tient.
 */
export function Toaster() {
  const [current, setCurrent] = useState<Shown>();
  const [spoken, setSpoken] = useState({ text: '', odd: false });
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    show = (t) => { setHeld(false); setCurrent(t); };
    // Une espace insécable en plus fait relire un texte identique au précédent.
    say = (text) => setSpoken((s) => ({ text, odd: !s.odd }));
    return () => { show = undefined; say = undefined; };
  }, []);

  useEffect(() => {
    if (!current || held) return;
    const duration = current.duration ?? (current.action ? Infinity : 6000);
    if (duration === Infinity) return;
    const timer = setTimeout(() => setCurrent(undefined), duration);
    return () => clearTimeout(timer);
  }, [current, held]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!current || !el) return;
    const place = () => {
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      // Centré sur le plan, comme le dock ; sur la fenêtre si le plan est caché ou trop étroit.
      const zone = document.querySelector('[data-toast-zone]')?.getBoundingClientRect();
      const left = zone && zone.width >= w + 16 ? zone.left + (zone.width - w) / 2 : (window.innerWidth - w) / 2;
      const obstacles = [...document.querySelectorAll('[data-toast-avoid]')].map((o) => o.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.left < left + w + 8 && r.right > left - 8);
      let top = window.innerHeight - h - 16;
      for (let again = true; again;) {
        const hit = obstacles.find((r) => r.top < top + h + 8 && r.bottom > top - 8);
        again = hit !== undefined && hit.top - h - 12 < top;
        if (hit) top = hit.top - h - 12;
      }
      el.style.left = `${Math.max(8, left)}px`;
      el.style.top = `${Math.max(8, top)}px`;
    };
    place();
    // Une feuille ou un dock peut apparaître ou grandir pendant ce temps.
    const timer = setInterval(place, 200);
    window.addEventListener('resize', place);
    return () => { clearInterval(timer); window.removeEventListener('resize', place); };
  }, [current]);

  const close = () => setCurrent(undefined);
  return (
    <>
      <div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{spoken.text}{spoken.odd ? '\u00a0' : ''}</div>
      {current && (
        <div key={current.id} ref={box} class="toast" role="group" aria-label="Message"
          onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
          onFocusIn={() => setHeld(true)} onFocusOut={() => setHeld(false)}>
          <span>{current.text}</span>
          {current.action && (
            <Button variant="quiet" onClick={() => { const { onSelect } = current.action!; close(); onSelect(); }}>{current.action.label}</Button>
          )}
          <IconButton icon="close" label="Fermer le message" onClick={close} />
        </div>
      )}
    </>
  );
}
