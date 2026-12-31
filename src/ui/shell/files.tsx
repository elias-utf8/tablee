import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { app } from '../../state/instance.ts';
import { parseDinner } from '../../state/parse.ts';
import { count } from '../../text.ts';
import { InputError } from '../../types.ts';
import { Button, Dialog } from '../kit/index.ts';
import { download } from './browser.ts';

const { store, notices } = app;

export function exportDinner(): void {
  download('tablee.json', 'application/json', JSON.stringify(store.get(), null, 2));
  notices.notify("Sauvegarde téléchargée. Le fichier n'est pas chiffré.");
}

export function RepairList({ repairs }: { repairs: readonly string[] }) {
  return <ul class="repairs">{repairs.map((r, i) => <li key={i}>{r}</li>)}</ul>;
}

/** Choix d'un fichier et lecture. `open` ouvre le sélecteur ; `element` est à placer dans la page. */
export function useImport(onDone: () => void): { open: () => void; element: ComponentChildren } {
  const input = useRef<HTMLInputElement>(null);
  const [repairs, setRepairs] = useState<string[]>();
  const read = async (file: File) => {
    try {
      const { state, repairs: found } = parseDinner(await file.text());
      store.replace('Importer un repas', state);
      app.offerUndo(`${count(state.guests.length, 'invité importé', 'invités importés', 'Aucun invité importé')}.`);
      if (found.length > 0) setRepairs(found);
      onDone();
    } catch (e) {
      notices.notify(e instanceof InputError ? e.message : "Le fichier n'a pas pu être lu.", { tone: 'bad' });
    }
  };
  const close = () => setRepairs(undefined);
  return {
    open: () => input.current?.click(),
    element: (
      <>
        <input ref={input} type="file" accept="application/json,.json" hidden aria-label="Sauvegarde à importer" onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void read(file);
        }} />
        <Dialog open={repairs !== undefined} title="Le repas est importé, avec des corrections" onClose={close}
          actions={<Button variant="primary" onClick={close}>Continuer</Button>}>
          <p>Certaines informations du fichier ne pouvaient pas être reprises telles quelles.</p>
          <RepairList repairs={repairs ?? []} />
        </Dialog>
      </>
    ),
  };
}
