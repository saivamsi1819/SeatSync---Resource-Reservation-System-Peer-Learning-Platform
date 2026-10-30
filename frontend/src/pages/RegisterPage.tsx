import { useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { FullPageLoader } from '../components/RequireAuth';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

const ROLL_PATTERN = /^[125][0-9]{2}(cs|ec|me|ad)[0-9]{4}$/;

export function RegisterPage() {
  const { status, register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const normalizedRoll = rollNumber.trim().toLowerCase();
  const emailPreview = useMemo(
    () => (normalizedRoll ? `${normalizedRoll}@iiitk.ac.in` : 'your-roll@iiitk.ac.in'),
    [normalizedRoll]
  );

  if (status === 'loading') return <FullPageLoader label="Opening registration…" />;
  if (status === 'authenticated') return <Navigate to="/app" replace />;

  const validate = () => {
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) next.fullName = 'Enter your full name.';
    if (!ROLL_PATTERN.test(normalizedRoll)) {
      next.rollNumber = 'Use your IIITDM roll number, for example 124cs0024.';
    }
    if (password.length < 10) next.password = 'Use at least 10 characters.';
    if (password.length > 72) next.password = 'Use at most 72 characters.';
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      await register(fullName.trim(), normalizedRoll, password);
      navigate('/app', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.details?.length) {
          setFieldErrors(
            Object.fromEntries(err.details.map((detail) => [detail.field, detail.message]))
          );
        }
      } else {
        setError('Could not reach SeatSync. Check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <p className="eyebrow">Student registration</p>
      <h1 className="auth-title">Create your account</h1>
      <p className="auth-lede">
        Your roll number becomes your SeatSync identity. No email verification, no separate
        username.
      </p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input
            id="fullName"
            className="input"
            type="text"
            autoComplete="name"
            placeholder="As it appears on the college record"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            aria-invalid={Boolean(fieldErrors.fullName)}
          />
          {fieldErrors.fullName && <p className="field-error">{fieldErrors.fullName}</p>}
        </div>

        <div className="field">
          <label htmlFor="rollNumber">Roll number</label>
          <input
            id="rollNumber"
            className="input"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="username"
            placeholder="124cs0024"
            value={rollNumber}
            onChange={(event) => setRollNumber(event.target.value)}
            aria-invalid={Boolean(fieldErrors.rollNumber)}
          />
          <p className="field-hint">
            Your college email: <strong>{emailPreview}</strong>
          </p>
          {fieldErrors.rollNumber && <p className="field-error">{fieldErrors.rollNumber}</p>}
        </div>

        <div className="field">
          <label htmlFor="newPassword">Password</label>
          <div className="input-wrap">
            <input
              id="newPassword"
              className="input"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 10 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
            />
            <button
              type="button"
              className="input-action"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <p className="field-hint">Use 10–72 characters. Stored as a bcrypt hash.</p>
          {fieldErrors.password && <p className="field-error">{fieldErrors.password}</p>}
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? (
            <>
              <span className="spinner" aria-hidden="true" /> Creating account…
            </>
          ) : (
            <>
              Create account <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>

      <p className="auth-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
      <p className="auth-hint">
        By continuing you agree to use the reserved rooms and equipment responsibly, and to
        finish on time.
      </p>
    </AuthLayout>
  );
}
