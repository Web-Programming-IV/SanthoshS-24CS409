import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, ArrowRight, Sparkles } from 'lucide-react'
import { createUserWithEmailAndPassword, getRedirectResult, GoogleAuthProvider, RecaptchaVerifier, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPhoneNumber, signInWithPopup, signInWithRedirect, updateProfile, type ConfirmationResult } from 'firebase/auth'
import { auth } from './firebase'

type Mode = 'login' | 'register' | 'forgot'
function normalizeIndianPhone(input: string): string {
  const compact = input.trim().replace(/[\s().-]/g, '')
  const digits = compact.startsWith('+') ? compact.slice(1) : compact
  const international = /^\d{10}$/.test(digits) ? `91${digits}` : digits
  if (!/^91[6-9]\d{9}$/.test(international)) throw new Error('Enter a valid 10-digit Indian mobile number beginning with 6, 7, 8, or 9.')
  return `+${international}`
}
function authErrorMessage(cause: unknown): string {
  const code = (cause as { code?: string })?.code
  const messages: Record<string, string> = {
    'auth/invalid-credential': 'Email or password is incorrect.', 'auth/email-already-in-use': 'An account already exists for this email.', 'auth/weak-password': 'Choose a stronger password (at least 6 characters).', 'auth/invalid-email': 'Enter a valid email address.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled before it finished.', 'auth/cancelled-popup-request': 'Another Google sign-in request is already open. Finish or close it and try again.', 'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Retrying with a redirect.', 'auth/unauthorized-domain': 'This domain is not authorized in Firebase Authentication.', 'auth/operation-not-allowed': 'This sign-in method is disabled in Firebase Authentication.', 'auth/network-request-failed': 'Network connection failed. Check your connection and try again.', 'auth/web-storage-unsupported': 'This browser blocks the storage Firebase needs. Allow site data and try again.', 'auth/account-exists-with-different-credential': 'This email already uses another sign-in method. Sign in with that method first.', 'auth/missing-app-credential': 'Firebase could not verify this app for phone sign-in. Check your authorized domains and reCAPTCHA setup.', 'auth/invalid-app-credential': 'Firebase rejected the phone verification request. Retry reCAPTCHA or check Firebase phone settings.',
    'auth/invalid-phone-number': 'Enter a valid 10-digit Indian mobile number.', 'auth/invalid-verification-code': 'That verification code is incorrect.', 'auth/code-expired': 'That verification code expired. Request a new one.', 'auth/session-expired': 'That verification code expired. Request a new one.', 'auth/too-many-requests': 'Too many attempts. Please wait and try again.', 'auth/quota-exceeded': 'SMS quota exceeded for this Firebase project. Try again later.', 'auth/captcha-check-failed': 'reCAPTCHA verification failed. Please try again.', 'auth/missing-phone-number': 'Enter your mobile number first.'
  }
  if (messages[code || '']) return messages[code || '']
  if (cause instanceof Error && cause.message.startsWith('Enter a valid 10-digit')) return cause.message
  return 'Authentication could not be completed. Check Firebase provider configuration and try again.'
}
export default function AuthPage({ mode, setMode }: { mode: Mode; setMode: (mode: Mode) => void }) {
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [phone, setPhone] = useState(''), [normalizedPhone, setNormalizedPhone] = useState(''), [code, setCode] = useState(''), [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null), [error, setError] = useState(''), [status, setStatus] = useState(''), [pending, setPending] = useState(false), [showPassword, setShowPassword] = useState(false), [resendSeconds, setResendSeconds] = useState(0)
  const verifierRef = useRef<RecaptchaVerifier | null>(null)
  const pendingRef = useRef(false)
  const redirectResultRef = useRef<ReturnType<typeof getRedirectResult> | null>(null)
  useEffect(() => () => verifierRef.current?.clear(), [])
  useEffect(() => {
    if (!resendSeconds) return
    const timer = window.setInterval(() => setResendSeconds(seconds => Math.max(0, seconds - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [resendSeconds])
  useEffect(() => {
    let mounted = true
    redirectResultRef.current ??= getRedirectResult(auth)
    void redirectResultRef.current.then(() => { if (mounted) setError('') }).catch(cause => { if (mounted) setError(authErrorMessage(cause)); console.error('Google redirect sign-in failed', (cause as { code?: string })?.code) })
    return () => { mounted = false }
  }, [])
  const run = async (action: () => Promise<unknown>) => {
    if (pendingRef.current) return
    pendingRef.current = true; setError(''); setStatus(''); setPending(true)
    try { await action() } catch (cause) {
      setError(authErrorMessage(cause))
      console.error('Firebase authentication action failed', (cause as { code?: string })?.code)
    } finally { pendingRef.current = false; setPending(false) }
  }
  const label = (title: string, child: ReactNode) => <label className="field"><span>{title}</span>{child}</label>
  const sendCode = () => run(async () => {
    const formatted = normalizeIndianPhone(phone)
    setNormalizedPhone(formatted)
    verifierRef.current?.clear()
    verifierRef.current = new RecaptchaVerifier(auth, 'phone-recaptcha', { size: 'invisible' })
    try {
      const result = await signInWithPhoneNumber(auth, formatted, verifierRef.current)
      setConfirmation(result); setCode(''); setResendSeconds(30); setStatus(`Verification code sent to ${formatted}.`)
    } catch (cause) { verifierRef.current.clear(); verifierRef.current = null; throw cause }
  })
  const googleSignIn = () => run(async () => {
    const provider = new GoogleAuthProvider()
    try { await signInWithPopup(auth, provider) }
    catch (cause) {
      const code = (cause as { code?: string })?.code
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported' || code === 'auth/network-request-failed') {
        await signInWithRedirect(auth, provider)
        return
      }
      throw cause
    }
  })
  const heading = mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : 'Reset your password'
  return <div className="auth-page"><div className="auth-brand"><div className="brand-mark"><Activity size={21}/></div>fitlife<span>.ai</span></div><div className="auth-content"><div className="auth-card"><div className="auth-welcome-icon"><Sparkles size={20}/></div><h1>{heading}</h1><p>{mode === 'login' ? 'Your next best day starts here.' : mode === 'register' ? 'Start building a healthier routine today.' : 'We will help you get back on track.'}</p>
    <form onSubmit={e => { e.preventDefault(); if (mode === 'forgot') void run(() => sendPasswordResetEmail(auth, email)); else if (mode === 'register') void run(async () => { const credential = await createUserWithEmailAndPassword(auth, email, password); const trimmedName = name.trim(); if (trimmedName) await updateProfile(credential.user, { displayName: trimmedName }) }); else void run(() => signInWithEmailAndPassword(auth, email, password)) }}>
      {mode === 'register' && label('Full name', <input value={name} onChange={e => setName(e.target.value)} placeholder="Your name" required/>)}
      {label('Email address', <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required/>)}
      {mode !== 'forgot' && label('Password', <div className="password-wrap"><input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" required/><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div>)}
      {mode === 'login' && <button className="forgot-link" type="button" onClick={() => setMode('forgot')}>Forgot password?</button>}{error && <div className="form-message" role="alert">{error}</div>}
      <button className="button button-primary auth-submit" disabled={pending}>{pending ? 'Please wait...' : mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset link'}<ArrowRight size={16}/></button>
    </form>
    {mode !== 'forgot' && <><div className="auth-divider">or continue with</div><button type="button" className="auth-option" disabled={pending} onClick={googleSignIn}>{pending ? 'Please wait...' : 'Continue with Google'}</button><div className="phone-signin">{label('Indian mobile number', <input type="tel" autoComplete="tel" value={phone} onChange={e => { setPhone(e.target.value); setNormalizedPhone('') }} placeholder="9876543210 or +919876543210"/>)}{normalizedPhone && <div className="phone-normalized">OTP will be sent to <strong>{normalizedPhone}</strong></div>}{status && <div className="auth-success-note" role="status">{status}</div>}{confirmation ? <>{label('6-digit verification code', <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter SMS code"/>)}<button type="button" className="button button-primary auth-submit" disabled={pending || code.length !== 6} onClick={() => void run(() => confirmation.confirm(code))}>{pending ? 'Verifying...' : 'Verify phone'}</button><button type="button" className="auth-option" disabled={pending || resendSeconds > 0} onClick={sendCode}>{resendSeconds > 0 ? `Resend code in ${resendSeconds}s` : 'Resend verification code'}</button></> : <button type="button" className="auth-option" disabled={pending || !phone.trim()} onClick={sendCode}>{pending ? 'Sending...' : 'Send phone code'}</button>}<div id="phone-recaptcha"/></div></>}
    <div className="auth-switch">{mode === 'login' ? <>New to FitLife? <button onClick={() => setMode('register')}>Create an account</button></> : <>Already have an account? <button onClick={() => setMode('login')}>Sign in</button></>}</div></div><div className="auth-foot">Legal documents are not available in this version. <button type="button" disabled title="Terms are not available yet">Terms</button> and <button type="button" disabled title="Privacy policy is not available yet">Privacy Policy</button></div></div><div className="auth-art"><div className="auth-art-glow"/><div className="auth-quote"><div className="auth-quote-mark">“</div><h2>Progress isn’t always linear. Showing up is what counts.</h2><span>YOUR JOURNEY, YOUR PACE.</span></div><div className="auth-decoration"><div className="auth-circle c1"/><div className="auth-circle c2"/><Activity size={68}/></div></div></div>
}
