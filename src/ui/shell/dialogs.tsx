import { app } from '../../state/instance.ts';
import { emptyState } from '../../state/model.ts';
import { Button, Dialog } from '../kit/index.ts';
import { download } from './browser.ts';

const { persistence, store, notices } = app;

export function ClearDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const clear = () => {
    onClose();
    if (persistence.eraseAll()) { app.offerUndo('Toutes les données ont été effacées.'); return; }
    store.replace('Tout effacer', emptyState());
    notices.notify("Le repas est effacé à l'écran, mais le navigateur a refusé d'effacer l'enregistrement.", { tone: 'bad' });
  };
  return (
    <Dialog open={open} title="Tout effacer ?" onClose={onClose} actions={<>
      <Button onClick={onClose}>Garder mes données</Button>
      <Button variant="primary" danger onClick={clear}>Tout effacer</Button>
    </>}>
      <p>Les invités, leurs relations, les tables et les réglages seront effacés de ce navigateur, ainsi que les copies de sécurité.</p>
      <p>Vous pourrez annuler tant que cette page reste ouverte.</p>
    </Dialog>
  );
}

export function PrivacyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const copies = open ? persistence.backups() : [];
  return (
    <Dialog open={open} title="Confidentialité" onClose={onClose} actions={<Button onClick={onClose}>Fermer</Button>}>
      <p>Tout ce que vous saisissez reste dans ce navigateur. Il n'y a ni compte ni serveur, et rien n'est envoyé sur internet.</p>
      <p>Les données ne sont pas chiffrées : toute personne qui utilise ce navigateur peut les lire. Sur un ordinateur partagé, effacez-les après usage.</p>
      <p>La sauvegarde complète contient tout, opinions et conflits compris. L'image du plan et la page imprimée ne montrent que les tables et les noms.</p>
      <p><a href="./licences.txt" target="_blank" rel="noopener">Licences des logiciels utilisés</a></p>
      {copies.length > 0 && (
        <>
          <p>Copies de sécurité faites avant un remplacement :</p>
          <ul class="copies">
            {copies.map(({ key, raw }, i) => (
              <li key={key}><Button onClick={() => download(`tablee-copie-${i + 1}.json`, 'application/json', raw)}>Télécharger la copie {i + 1}</Button></li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
