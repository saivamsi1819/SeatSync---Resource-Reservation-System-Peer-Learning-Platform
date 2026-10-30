import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Brand } from '../components/Brand';
import { useAuth } from '../context/AuthContext';

export function NotFoundPage() {
  const { status } = useAuth();

  return (
    <div className="not-found">
      <Brand />
      <p className="eyebrow">404</p>
      <h1>That page is not on the floor plan.</h1>
      <p>The link may be old, or the screen has not been built yet.</p>
      <div className="not-found-actions">
        <Link to={status === 'authenticated' ? '/app' : '/'} className="btn btn-primary">
          <ArrowLeft size={16} />
          {status === 'authenticated' ? 'Back to dashboard' : 'Back to home'}
        </Link>
      </div>
    </div>
  );
}
