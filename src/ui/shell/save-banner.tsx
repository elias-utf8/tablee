import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { useStore } from '../../state/cell.ts';
import { app } from '../../state/instance.ts';
import { Button, Dialog, Icon } from '../kit/index.ts';
import { download } from './browser.ts';
import { exportDinner, RepairList } from './files.tsx';

const { persistence, notices } = app;

function Banner({ bad, children, actions }: { bad?: boolean; children: ComponentChildren; actions: ComponentChildren }) {
  return (
    <div class={`banner${bad ? ' bad' : ''}`} role="region" aria-label="Enregistrement">
      <Icon name={bad ? 'alert' : 'info'} /><p>{children}</p><div class="banner-actions">{actions}</div>
    </div>
  );
}
const original = (raw: string) => download('tablee-original.json', 'application/json', raw);

/** Avertissement permanent tant que les modifications ne sont pas enregistrées. */
export function SaveBanner() {
  const status = useStore(persistence.status);
  const { repairs, raw } = persistence.loaded;
  const [copied, setCopied] = useState<string>();
  const [seen, setSeen] = useState(repairs.length === 0);
  const [detail, setDetail] = useState(false);
  const keepMine = (content: string | null) => {
    // Sans copie possible dans le navigateur, le fichier téléchargé en tient lieu.
    if (persistence.overwrite() || (content !== null && copied === content && persistence.overwrite({ withoutBackup: true }))) {
      notices.notify('Ce repas est de nouveau enregistré.');
    } else if (persistence.status.get().kind !== 'failed') {
      notices.notify("Le navigateur n'a pas pu garder une copie de l'original. Téléchargez-le d'abord, puis réessayez.", { tone: 'bad' });
    }
  };
  const get = (content: string) => { original(content); setCopied(content); };

  if (status.kind === 'failed') {
    return (
      <Banner bad actions={<Button onClick={exportDinner}>Télécharger une sauvegarde</Button>}>
        <strong>Rien n'est enregistré.</strong> Le navigateur refuse l'écriture : vos modifications seront perdues à la fermeture de la page.
      </Banner>
    );
  }
  if (status.kind === 'blocked') {
    return (
      <Banner bad actions={<>
        <Button onClick={() => get(status.raw)}>Télécharger l'original</Button>
        <Button variant="quiet" onClick={() => keepMine(status.raw)}>Remplacer par ce repas</Button>
      </>}>
        <strong>Rien n'est enregistré.</strong> {status.reason === 'unreadable'
          ? 'Les données trouvées dans ce navigateur sont illisibles. Elles sont laissées intactes.'
          : "Des données ont dû être réparées, sans copie possible de l'original. Il est laissé intact."}
      </Banner>
    );
  }
  if (status.kind === 'conflict') {
    const other = status.raw;
    return (
      <Banner bad actions={<>
        <Button onClick={() => { if (!persistence.takeOther()) notices.notify("L'autre version est illisible. Celle-ci reste à l'écran.", { tone: 'bad' }); }}>
          {other === null ? 'Effacer ici aussi' : "Prendre l'autre version"}
        </Button>
        <Button variant="quiet" onClick={() => keepMine(other)}>Garder celle-ci</Button>
        {other !== null && <Button variant="quiet" onClick={() => get(other)}>Télécharger l'autre</Button>}
      </>}>
        <strong>Rien n'est enregistré.</strong> {other === null ? 'Un autre onglet a tout effacé.' : 'Un autre onglet a modifié ce repas.'}
      </Banner>
    );
  }
  if (seen) return null;
  return (
    <>
      <Banner actions={<>
        <Button onClick={() => setDetail(true)}>Voir les corrections</Button>
        <Button variant="quiet" onClick={() => setSeen(true)}>Fermer</Button>
      </>}>Des informations illisibles ont été corrigées à l'ouverture. Une copie de l'original est gardée dans ce navigateur.</Banner>
      <Dialog open={detail} title="Corrections faites à l'ouverture" onClose={() => setDetail(false)} actions={<>
        <Button onClick={() => setDetail(false)}>Fermer</Button>
        {raw !== undefined && <Button onClick={() => original(raw)}>Télécharger l'original</Button>}
      </>}><RepairList repairs={repairs} /></Dialog>
    </>
  );
}
