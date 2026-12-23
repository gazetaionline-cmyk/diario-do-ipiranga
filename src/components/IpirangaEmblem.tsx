interface IpirangaEmblemProps {
  className?: string;
}

/**
 * Emblema editorial minimalista inspirado no Monumento à Independência (Ipiranga).
 */
export function IpirangaEmblem({ className = 'h-10 w-10' }: IpirangaEmblemProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Arco dourado sutil em referência ao monumento e à tradição editorial */}
      <path
        d="M10 47C10 28 19.5 14 32 14C44.5 14 54 28 54 47"
        stroke="#b45309"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Escadaria / base */}
      <rect x="13" y="49" width="38" height="3.5" rx="1" fill="currentColor" />
      <rect x="17" y="44" width="30" height="3.5" rx="1" fill="currentColor" />
      {/* Corpo do monumento */}
      <rect x="23" y="29" width="18" height="13.5" rx="1" fill="currentColor" />
      <rect x="27" y="33.5" width="10" height="1.8" rx="0.9" fill="#fdfbf3" />
      {/* Silhueta simplificada do grupo escultórico no topo */}
      <path
        d="M25.5 29L27.5 23.5L30.5 21.5L32.5 17.5L35 17.5L36 21.5L39 23.5L38.5 29Z"
        fill="currentColor"
      />
    </svg>
  );
}
