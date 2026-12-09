import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export type AuthMode = 'login' | 'signup' | 'reset' | 'update'

type AuthModalProps = {
  mode: AuthMode
  onModeChange: (mode: AuthMode) => void
  onClose: () => void
}

function getErrorMessage(message: string) {
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.'
  if (/user already registered/i.test(message)) return 'An account with this email already exists. Please log in.'
  if (/email not confirmed/i.test(message)) return 'Please confirm your email using the link we sent you.'
  if (/password should be at least/i.test(message)) return 'Use a password with at least 8 characters.'
  return message
}

export function AuthModal({ mode, onModeChange, onClose }: AuthModalProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const isConfigured = Boolean(supabase)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!supabase) {
      setError('Authentication is not configured yet. Add your Supabase URL and publishable/anon key to .env.local.')
      return
    }

    setBusy(true)
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        })
        if (authError) throw authError
        if (data.session) {
          setMessage('Your account is ready. You are now signed in.')
          window.setTimeout(onClose, 900)
        } else {
          setMessage('Account created. Check your inbox and confirm your email before logging in.')
        }
      } else if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (authError) throw authError
        setMessage('Signed in successfully.')
        window.setTimeout(onClose, 500)
      } else if (mode === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        })
        if (authError) throw authError
        setMessage('If an account exists for this email, a password reset link has been sent.')
      } else {
        const { error: authError } = await supabase.auth.updateUser({ password })
        if (authError) throw authError
        setMessage('Password updated successfully. You can continue using PDFilo.')
        window.setTimeout(onClose, 900)
      }
    } catch (caught) {
      setError(getErrorMessage(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : mode === 'update' ? 'Choose a new password' : 'Welcome back'
  const description = mode === 'signup'
    ? 'Sign up to create your free PDFilo account.'
    : mode === 'reset'
      ? 'Enter your account email and we will send a password reset link.'
      : mode === 'update'
        ? 'Choose a new password for your account.'
        : 'Log in to your PDFilo account.'

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="tool-modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="close" onClick={onClose} aria-label="Close authentication dialog">×</button>
        <div className="auth-brand"><span className="brand-mark"><span>PDF</span></span> PDFilo</div>
        <h2 id="auth-title">{title}</h2>
        <p className="auth-subtitle">{description}</p>

        <form className="auth-form" onSubmit={(event) => { void submit(event) }}>
          {mode !== 'update' && (
            <label className="auth-field">
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
          )}
          {mode !== 'reset' && (
            <label className="auth-field">
              Password
              <input
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
              />
            </label>
          )}
          <button className="auth-submit" type="submit" disabled={busy || !isConfigured}>
            {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : mode === 'update' ? 'Update password' : 'Log in'}
          </button>
        </form>

        {!isConfigured && (
          <div className="auth-setup">
            Supabase setup is required before authentication can be used. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to your local <code>.env.local</code> file and configure the same values in your hosting provider.
          </div>
        )}
        {error && <div className="auth-message auth-error" role="alert">{error}</div>}
        {message && <div className="auth-message" role="status">{message}</div>}

        {mode === 'login' && <button className="auth-switch" onClick={() => { onModeChange('reset'); setError(''); setMessage('') }}>Forgot password?</button>}
        {(mode === 'signup' || mode === 'reset') && <button className="auth-switch" onClick={() => { onModeChange('login'); setError(''); setMessage('') }}>Already have an account? Log in</button>}
        {mode === 'login' && <button className="auth-switch" onClick={() => { onModeChange('signup'); setError(''); setMessage('') }}>New to PDFilo? Create an account</button>}
        <p className="auth-footnote">Your password is handled by Supabase Auth. PDFilo never receives or stores it.</p>
      </section>
    </div>
  )
}
