import '@fontsource-variable/geist';
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { CheckIcon } from '@phosphor-icons/react/Check';
import { EyeIcon } from '@phosphor-icons/react/Eye';
import { EyeSlashIcon } from '@phosphor-icons/react/EyeSlash';
import { KeyIcon } from '@phosphor-icons/react/Key';
import { PauseIcon } from '@phosphor-icons/react/Pause';
import { PlayIcon } from '@phosphor-icons/react/Play';
import { SignOutIcon } from '@phosphor-icons/react/SignOut';
import { StrictMode, useEffect, useRef, useState } from 'react';
import type { ComponentPropsWithoutRef, FormEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ApiError, auth } from './api';
import type { User } from './api';
import artwork from './auth-art-booklet.webp';
import './styles.css';

function Frame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [artworkPaused, setArtworkPaused] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    const from = previousPath.current;
    previousPath.current = pathname;
    if ((from === '/signin' && pathname === '/signup') || (from === '/signup' && pathname === '/signin')) {
      window.scrollTo(0, 0);
      panel.current?.querySelector<HTMLElement>('#page-heading')?.focus({ preventScroll: true });
    }
  }, [pathname]);

  return (
    <main className="shell" data-layout={pathname === '/signup' ? 'signup' : 'default'}>
      <aside className="art" data-paused={artworkPaused}>
        <p className="art-title">Turn what you know into training.</p>
        <div className="art-scene" aria-hidden="true">
          <div className="art-shadow" />
          <div className="art-book">
            <img src={artwork} alt="" fetchPriority="high" />
            <div className="art-light" />
          </div>
        </div>
        <button className="art-control" type="button"
          aria-label={artworkPaused ? 'Resume artwork animation' : 'Pause artwork animation'}
          onClick={() => setArtworkPaused((paused) => !paused)}>
          {artworkPaused ? <PlayIcon size={18} weight="fill" aria-hidden="true" /> :
            <PauseIcon size={18} weight="fill" aria-hidden="true" />}
        </button>
      </aside>
      <div className="auth-card">
        <div className="wordmark"><span className="brand-mark" aria-hidden="true">eg</span>Easygenerator</div>
        <section className="panel" key={pathname} ref={panel} aria-labelledby="page-heading">{children}</section>
      </div>
    </main>
  );
}

type FieldName = 'name' | 'email' | 'password';
type Errors = Partial<Record<FieldName, string>>;

function Field({ label, error, hintId, children, ...props }: ComponentPropsWithoutRef<'input'> & {
  id: FieldName;
  label: string;
  error?: string;
  hintId?: string;
  children?: ReactNode;
}) {
  const errorId = error ? `${props.id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={props.id}>{label}</label>
      <div className="input-wrap">
        <input {...props} aria-invalid={!!error} aria-describedby={describedBy || undefined} />
        {children}
      </div>
      {error && <p className="field-error" id={errorId} role="alert">{error}</p>}
    </div>
  );
}

const passwordRules = [
  { text: 'At least 8 characters', error: 'Use at least 8 characters.', check: (password: string) => Array.from(password).length >= 8 },
  { text: 'A letter, a number, and a special character', error: 'Include a letter, a number, and a special character.', check: (password: string) =>
    /\p{L}/u.test(password) && /\p{Nd}/u.test(password) && /[\p{P}\p{S}]/u.test(password) },
];

function AuthForm({ signup = false }: { signup?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const registered = !signup && location.state?.registered === true;
  const heading = signup ? 'Create your account' : 'Sign in';

  useEffect(() => {
    document.title = `${heading} | Easygenerator`;
  }, [heading]);

  function clearError(field: FieldName) {
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    setMessage('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();
    const email = String(fields.get('email') ?? '').trim();
    const submittedPassword = String(fields.get('password') ?? '');
    const nextErrors: Errors = {};
    if (signup && Array.from(name).length < 3) nextErrors.name = 'Enter at least 3 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) nextErrors.email = 'Enter a valid email address.';
    const unmetRule = signup && passwordRules.find((rule) => !rule.check(submittedPassword));
    if (unmetRule) nextErrors.password = unmetRule.error;
    if (!signup && !submittedPassword) nextErrors.password = 'Enter your password.';
    setErrors(nextErrors);
    setMessage('');
    const firstInvalid = Object.keys(nextErrors)[0];
    if (firstInvalid) {
      form.current?.querySelector<HTMLElement>(`#${firstInvalid}`)?.focus();
      return;
    }

    setPending(true);
    try {
      if (signup) {
        await auth.signup({ name, email, password: submittedPassword });
        navigate('/signin', { state: { registered: true, email } });
      } else {
        await auth.signin({ email, password: submittedPassword });
        navigate('/app', { replace: true });
      }
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 409) {
        setErrors({ email: 'An account already uses this email address.' });
        form.current?.querySelector<HTMLElement>('#email')?.focus();
      } else if (status === 401) setMessage('Email or password is incorrect.');
      else if (status === 400) setMessage('Check your details and try again.');
      else if (status === 429) setMessage('Too many attempts. Try again in a few minutes.');
      else setMessage('We couldn’t connect. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <header>
        <h1 id="page-heading" tabIndex={-1}>{heading}</h1>
        {registered && <p className="notice" role="status"><CheckIcon size={18} weight="bold" aria-hidden="true" />Account created. Sign in to continue.</p>}
      </header>
      <form ref={form} onSubmit={submit} noValidate aria-busy={pending}>
        {signup && <Field id="name" name="name" label="Full name" autoComplete="name" required error={errors.name} onChange={() => clearError('name')} />}
        <Field id="email" name="email" label="Email address" type="email" autoComplete="email" required
          defaultValue={registered ? location.state.email : ''} error={errors.email} onChange={() => clearError('email')} />
        <Field id="password" name="password" label="Password" type={showPassword ? 'text' : 'password'}
          value={password} autoComplete={signup ? 'new-password' : 'current-password'} required
          hintId={signup ? 'password-rules' : undefined} error={errors.password}
          onChange={(event) => { setPassword(event.target.value); clearError('password'); }}>
          <button className="visibility" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword((visible) => !visible)}>
            {showPassword ? <EyeSlashIcon size={20} aria-hidden="true" /> : <EyeIcon size={20} aria-hidden="true" />}
          </button>
        </Field>
        {signup && (
          <ul className="rules" id="password-rules" aria-label="Password requirements">
            {passwordRules.map(({ text, check }) => (
              <li key={text} data-met={check(password)}>
                {check(password) ? <CheckIcon size={15} weight="bold" aria-hidden="true" /> : <span aria-hidden="true" />}
                {text}
                {check(password) && <span className="sr-only"> (met)</span>}
              </li>
            ))}
          </ul>
        )}
        {message && <p className="form-error" role="alert">{message}</p>}
        <button className="primary" type="submit" disabled={pending}>
          {pending ? (signup ? 'Creating account…' : 'Signing in…') : (signup ? 'Create account' : 'Sign in')}
          <ArrowRightIcon size={19} weight="bold" aria-hidden="true" />
        </button>
      </form>
      <p className="switch">{signup ? 'Already have an account?' : 'New to Easygenerator?'}{' '}
        <Link to={signup ? '/signin' : '/signup'}>{signup ? 'Sign in' : 'Create an account'}</Link>
      </p>
    </>
  );
}

type SessionState = { type: 'loading' | 'signed-out' | 'error' } | { type: 'ready'; user: User };

function Welcome() {
  const navigate = useNavigate();
  const [session, setSession] = useState<SessionState>({ type: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => {
    document.title = 'Account | Easygenerator';
    const controller = new AbortController();
    void auth.me(controller.signal).then(
      ({ user }) => { if (!controller.signal.aborted) setSession({ type: 'ready', user }); },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setSession({ type: error instanceof ApiError && error.status === 401 ? 'signed-out' : 'error' });
        }
      },
    );
    return () => controller.abort();
  }, [attempt]);

  async function logout() {
    if (pending) return;
    setPending(true);
    setLogoutError('');
    try {
      await auth.logout();
      setSession({ type: 'signed-out' });
      navigate('/signin', { replace: true });
    } catch {
      setLogoutError('We couldn’t sign you out. Please try again.');
      setPending(false);
    }
  }

  if (session.type === 'signed-out') return <Navigate to="/signin" replace />;
  return (
    <>
      {session.type === 'ready' ? (
        <>
          <KeyIcon size={32} className="session-icon" aria-hidden="true" />
          <h1 id="page-heading">Welcome to the application.</h1>
          <div className="account">
            <strong>{session.user.name}</strong>
            <span>{session.user.email}</span>
          </div>
          {logoutError && <p className="form-error" role="alert">{logoutError}</p>}
          <button className="secondary" type="button" onClick={logout} disabled={pending}>
            <SignOutIcon size={20} aria-hidden="true" />{pending ? 'Signing out…' : 'Sign out'}
          </button>
        </>
      ) : session.type === 'loading' ? (
        <div role="status" className="loading">
          <h1 id="page-heading" className="sr-only">Checking your session</h1>
          <div aria-hidden="true" /><div aria-hidden="true" /><div aria-hidden="true" />
        </div>
      ) : (
        <>
          <h1 id="page-heading">Couldn’t check your session</h1>
          <p className="form-error" role="alert">Check your connection and try again.</p>
          <button className="secondary" type="button" onClick={() => {
            setSession({ type: 'loading' });
            setAttempt((previous) => previous + 1);
          }}>Try again</button>
        </>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Frame>
        <Routes>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="/signup" element={<AuthForm key="signup" signup />} />
          <Route path="/signin" element={<AuthForm key="signin" />} />
          <Route path="/app" element={<Welcome />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Frame>
    </BrowserRouter>
  </StrictMode>,
);
