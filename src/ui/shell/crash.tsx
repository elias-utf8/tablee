import { Component, type ComponentChildren } from 'preact';
import { download } from './browser.ts';

/** Lit l'enregistrement tel quel, sans passer par le code qui vient peut-être d'échouer. */
function savedDinner(): string | null {
  try { return localStorage.getItem('seat-m'); } catch { return null; }
}

/** Ne dépend ni du kit ni de l'état. N'efface rien. */
export function Crash() {
  const raw = savedDinner();
  return (
    <main class="crash">
      <h1>L'application s'est arrêtée</h1>
      <p>Une erreur inattendue s'est produite. {raw === null ? "Aucune donnée enregistrée n'a été trouvée." : 'Vos données enregistrées sont intactes dans ce navigateur.'}</p>
      <div class="crash-actions">
        <button type="button" class="btn btn-primary" onClick={() => location.reload()}>Recharger la page</button>
        {raw !== null && <button type="button" class="btn" onClick={() => download('tablee.json', 'application/json', raw)}>Télécharger mes données</button>}
      </div>
    </main>
  );
}

export class Boundary extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  override state = { failed: false };
  static override getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) { console.error(error); }
  render() { return this.state.failed ? <Crash /> : this.props.children; }
}
