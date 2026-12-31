/** Le même dessin que l'icône de l'onglet, dans `index.html` : changer les deux ensemble. */
export function Logo() {
  return (
    <svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#1c5a48" />
      <g fill="#fff">
        <rect x="9" y="11" width="14" height="10" rx="2" />
        <rect x="10" y="5" width="5" height="3" rx="1" /><rect x="17" y="5" width="5" height="3" rx="1" />
        <rect x="10" y="24" width="5" height="3" rx="1" /><rect x="17" y="24" width="5" height="3" rx="1" />
        <rect x="4" y="13" width="3" height="6" rx="1" /><rect x="25" y="13" width="3" height="6" rx="1" />
      </g>
    </svg>
  );
}
