interface IpirangaEmblemProps {
  className?: string;
}

/**
 * Emblema oficial do Diário do Ipiranga (pin com o Museu do Ipiranga).
 */
export function IpirangaEmblem({
  className = 'h-10 w-auto',
}: IpirangaEmblemProps) {
  return (
    <img
      src="/logo-ipiranga.png"
      alt="Emblema Diário do Ipiranga"
      className={`object-contain ${className}`}
    />
  );
}
