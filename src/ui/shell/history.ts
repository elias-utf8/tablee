import { app } from '../../state/instance.ts';
import { announce } from '../kit/index.ts';

const { store } = app;

export function undo(): void {
  const label = store.undo();
  if (label) announce(`Annulé : ${label}.`);
}
export function redo(): void {
  const label = store.redo();
  if (label) announce(`Rétabli : ${label}.`);
}

const NOT_TEXT = new Set(['checkbox', 'radio', 'range', 'button', 'file', 'submit', 'reset', 'color']);
/** Dans un texte, le navigateur a sa propre annulation. */
const isTyping = (el: Element | null) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TEXT.has(el.type)) || (el instanceof HTMLElement && el.isContentEditable);

/** Ctrl+Z, Ctrl+Maj+Z et Ctrl+Y, ou Cmd sur Mac. */
export function onHistoryKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey) || isTyping(document.activeElement) || document.querySelector('dialog[open]')) return;
  const key = e.key.toLowerCase();
  if (key === 'z') (e.shiftKey ? redo : undo)();
  else if (key === 'y' && !e.shiftKey) redo();
  else return;
  e.preventDefault();
}
