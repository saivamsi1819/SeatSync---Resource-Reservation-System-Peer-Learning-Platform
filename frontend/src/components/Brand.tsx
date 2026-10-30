import { Link } from 'react-router-dom';

interface BrandProps {
  to?: string;
  inverse?: boolean;
}

export function Brand({ to = '/', inverse = false }: BrandProps) {
  return (
    <Link to={to} className={`brand${inverse ? ' is-inverse' : ''}`} aria-label="SeatSync home">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
          <path
            d="M6.5 5v8.2A2.3 2.3 0 0 0 8.8 15.5h6.4a2.3 2.3 0 0 0 2.3-2.3V5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path d="M4.5 15.8h15V19h-15z" fill="currentColor" />
        </svg>
      </span>
      <span className="brand-word">SeatSync</span>
    </Link>
  );
}
