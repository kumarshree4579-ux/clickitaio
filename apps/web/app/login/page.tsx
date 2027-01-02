'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import API from '../../lib/api';
import GenderPicker from '../../components/GenderPicker';

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [isNewUser, setIsNewUser] = useState(false);
  const [name, setName] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    if (token && user) {
      localStorage.removeItem('token');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
      localStorage.removeItem('cart');
      localStorage.removeItem('coupon');
    }
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  // APK OTP auto-fill — triggered when OTP step starts
  useEffect(() => {
    if (step !== 'otp') return;

    // 1. Signal native APK bridge to start SMS User Consent listener
    if (typeof window !== 'undefined' && (window as any).__clickitRequestOtpHint) {
      (window as any).__clickitRequestOtpHint();
    }

    // 2. APK bridge callback
    const nativeHandler = (e: Event) => {
      const code = (e as CustomEvent).detail?.otp;
      if (code && /^\d{6}$/.test(code)) setOtp(code);
    };
    window.addEventListener('clickit_otp', nativeHandler);

    // 3. Web OTP API — works on Chrome Android without any SMS permission
    //    SMS must end with: \n@clickitltd.in #123456
    let abortController: AbortController | null = null;
    if (typeof window !== 'undefined' && 'OTPCredential' in window) {
      abortController = new AbortController();
      navigator.credentials.get({
        // @ts-ignore — OTPCredential not in all TS libs yet
        otp: { transport: ['sms'] },
        signal: abortController.signal,
      } as any).then((credential: any) => {
        if (credential?.code && /^\d{6}$/.test(credential.code)) {
          setOtp(credential.code);
        }
      }).catch(() => { /* dismissed or not supported */ });
    }

    return () => {
      window.removeEventListener('clickit_otp', nativeHandler);
      abortController?.abort();
    };
  }, [step]);

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const input = email.trim();
    const isMobileInput = /^\d+$/.test(input);
    if (isMobileInput && input.length !== 10) { setError('Please enter a valid 10-digit mobile number'); return; }
    if (!isMobileInput && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) { setError('Please enter a valid email address'); return; }
    setLoading(true);
    const body = isMobileInput ? { mobile: input } : { email: input };
    const res = await fetch(`${API}/auth/request-otp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    setLoading(false);
    const data = await res.json();
    if (res.ok) { setStep('otp'); setCountdown(30); setIsNewUser(data.isNewUser); }
    else { setError(data.error || "We couldn't send a verification code. Please try again."); }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError('');
    const input = email.trim();
    const isMobile = /^\d{10}$/.test(input);
    const body = isMobile
      ? { mobile: input, otp, name: isNewUser ? name : undefined, gender: isNewUser ? gender : undefined, dateOfBirth: isNewUser ? dateOfBirth : undefined }
      : { email: input, otp, name: isNewUser ? name : undefined, gender: isNewUser ? gender : undefined, dateOfBirth: isNewUser ? dateOfBirth : undefined };
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(`${API}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'That verification code is incorrect. Please try again.'); return; }
      localStorage.setItem('token', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      localStorage.setItem('user', JSON.stringify(data.user));
      window.dispatchEvent(new Event('clickit:auth-changed'));
      router.push('/');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setError('Verification took too long. Please try again.');
      } else {
        setError('Could not connect to the server. Please try again.');
      }
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-white">

      {/* ── Left panel (desktop only) ── */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] relative overflow-hidden flex-col" style={{ background: 'linear-gradient(135deg, #0a3d1f 0%, #05b966 60%, #a3e635 100%)' }}>
        {/* Decorative circles */}
        <div className="absolute -top-32 -left-32 w-[500px] h-[500px] rounded-full" style={{ background: 'rgba(255,255,255,0.04)' }} />
        <div className="absolute -bottom-40 -right-20 w-[420px] h-[420px] rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }} />
        <div className="absolute top-1/3 right-0 w-64 h-64 rounded-full" style={{ background: 'rgba(255,255,255,0.03)' }} />

        {/* Top logo */}
        <div className="relative z-10 p-10">
          <Link href="/" className="flex items-center gap-3 w-fit group">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20">
              <img src="/logo.webp" alt="Clickit" style={{ height: '22px', width: 'auto' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            </div>
            <span className="text-white font-bold text-xl tracking-tight">Clickit</span>
          </Link>
        </div>

        {/* Center content */}
        <div className="relative z-10 flex-1 flex flex-col justify-center px-10 xl:px-16 pb-10">
          <div className="max-w-md">
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur border border-white/15 rounded-full px-4 py-1.5 mb-8">
              <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
              <span className="text-white/80 text-xs font-semibold tracking-wide uppercase">Trusted by 10,000+ customers</span>
            </div>

            <h2 className="text-4xl xl:text-5xl font-black text-white leading-[1.1] tracking-tight">
              Your favourite<br />
              <span className="text-emerald-200">store,</span> delivered<br />
              to your door.
            </h2>
            <p className="text-white/60 mt-5 text-base leading-relaxed max-w-sm">
              Fresh groceries, daily essentials, and more — at prices that make sense.
            </p>

            {/* Stats row */}
            <div className="flex items-center gap-6 mt-10">
              {[
                { value: '10K+', label: 'Happy customers' },
                { value: '500+', label: 'Products' },
                { value: '2hr', label: 'Avg. delivery' },
              ].map(s => (
                <div key={s.label}>
                  <p className="text-white font-black text-2xl">{s.value}</p>
                  <p className="text-white/50 text-xs mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Feature list */}
            <div className="mt-10 space-y-3">
              {[
                { icon: '🚚', text: 'Free delivery on orders above ₹500' },
                { icon: '↩️', text: 'Hassle-free 7-day returns' },
                { icon: '🔒', text: 'Secure payments — Razorpay & COD' },
              ].map(f => (
                <div key={f.text} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-base shrink-0">{f.icon}</div>
                  <span className="text-white/75 text-sm">{f.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom */}
        <div className="relative z-10 px-10 pb-8">
          <p className="text-white/30 text-xs">© {new Date().getFullYear()} Clickit E-Commerce Private Limited.</p>
        </div>
      </div>

      {/* ── Right panel — form ── */}
      <div className="flex-1 flex flex-col min-h-screen bg-gray-50 lg:bg-white">

        {/* Mobile top bar */}
        <div className="lg:hidden flex items-center justify-between px-5 pt-6 pb-2">
          <Link href="/" className="flex items-center gap-2">
            <img src="/logo.webp" alt="Clickit" style={{ height: '26px', width: 'auto' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          </Link>
          <Link href="/products" className="text-xs text-gray-500 font-semibold hover:text-gray-800 flex items-center gap-1">
            Browse store
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
          </Link>
        </div>

        {/* Desktop top-right nav */}
        <div className="hidden lg:flex items-center justify-end px-10 pt-8">
          <Link href="/products" className="text-sm text-gray-400 hover:text-gray-700 font-medium flex items-center gap-1.5 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg>
            Browse as guest
          </Link>
        </div>

        {/* Form area */}
        <div className="flex-1 flex flex-col items-center justify-center px-5 py-8 sm:px-10">
          <div className="w-full max-w-[400px]">

            {/* Heading */}
            <div className="mb-8">
              <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                {step === 'email' ? 'Sign in to Clickit' : 'Enter your code'}
              </h1>
              <p className="text-gray-400 text-sm mt-2 leading-relaxed">
                {step === 'email'
                  ? 'Use your email or phone — no password needed.'
                  : <span>We sent a 6-digit code to <span className="font-semibold text-gray-700">{email}</span></span>}
              </p>
            </div>

            {/* Error */}
            {error && (
              <div className="mb-5 flex items-start gap-2.5 bg-red-50 border border-red-100 text-red-600 text-sm px-4 py-3 rounded-2xl">
                <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {error}
              </div>
            )}

            {step === 'email' ? (
              <form onSubmit={requestOtp} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">Email or Phone Number</label>
                  <div className="relative">
                    {email.length > 0 && /^\d+$/.test(email) ? (
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none gap-2">
                        <span className="text-gray-600 font-semibold text-sm">+91</span>
                        <div className="h-4 w-px bg-gray-300" />
                      </div>
                    ) : (
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                      </div>
                    )}
                    <input
                      type="text"
                      inputMode={email.length > 0 && /^\d+$/.test(email) ? 'numeric' : 'text'}
                      maxLength={255}
                      value={email}
                      onChange={e => { const v = e.target.value; if (/^\d+$/.test(v) && v.length > 10) return; setEmail(v); }}
                      required
                      placeholder="Enter email or 10-digit mobile"
                      autoFocus
                      className={`w-full bg-gray-50 border border-gray-200 rounded-xl ${email.length > 0 && /^\d+$/.test(email) ? 'pl-[72px]' : 'pl-10'} pr-4 py-3 text-sm text-gray-900 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-gray-400`}
                    />
                  </div>
                </div>

                <button type="submit" disabled={loading}
                  className="w-full bg-primary hover:bg-primary-dark text-white font-bold py-3.5 rounded-xl transition-all disabled:opacity-60 flex items-center justify-center gap-2 text-sm shadow-sm">
                  {loading ? <><Spinner /> Sending code...</> : <>Continue <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg></>}
                </button>

                <div className="flex items-center gap-3 my-1">
                  <div className="flex-1 h-px bg-gray-100" />
                  <span className="text-xs text-gray-400">or</span>
                  <div className="flex-1 h-px bg-gray-100" />
                </div>

                <Link href="/products"
                  className="w-full flex items-center justify-center gap-2 border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 font-semibold py-3 rounded-xl text-sm transition-all">
                  <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                  </svg>
                  Browse as guest
                </Link>

                <p className="text-center text-[11px] text-gray-400 mt-4">
                  By continuing, you agree to our{' '}
                  <Link href="/pages/terms" className="text-primary hover:underline">Terms</Link> and{' '}
                  <Link href="/pages/privacy" className="text-primary hover:underline">Privacy Policy</Link>
                </p>
              </form>
            ) : (
              <form onSubmit={verifyOtp} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-semibold text-gray-700">6-digit code</label>
                    <span className={`text-xs font-bold tabular-nums ${countdown > 0 ? 'text-primary' : 'text-gray-400'}`}>
                      {countdown > 0 ? `Resend in ${countdown}s` : 'Code expired'}
                    </span>
                  </div>
                  <OtpInput value={otp} onChange={setOtp} />
                  <div className="flex items-center justify-between mt-3">
                    <p className="text-xs text-gray-400">Sent to {email}</p>
                    {countdown <= 0 && (
                      <button type="button" onClick={requestOtp as any} className="text-xs text-primary hover:underline font-semibold">Resend code</button>
                    )}
                  </div>
                </div>

                {isNewUser && (
                  <div className="space-y-4 rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
                    <div>
                      <h2 className="text-sm font-bold text-gray-900">A little about you</h2>
                      <p className="mt-1 text-xs leading-relaxed text-gray-500">Add your details to set up your Clickit account.</p>
                    </div>
                    <div>
                      <label htmlFor="signup-name" className="mb-1.5 block text-sm font-semibold text-gray-700">Full name</label>
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        required
                        maxLength={100}
                        placeholder="e.g. Alex Sharma"
                        className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 transition-all placeholder:text-gray-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <GenderPicker
                          id="signup-gender"
                          value={gender}
                          onChange={setGender}
                        />
                      </div>
                      <div>
                        <label htmlFor="signup-date-of-birth" className="mb-1.5 block text-sm font-semibold text-gray-700">Date of birth <span className="text-gray-400 font-normal">(optional)</span></label>
                        <input
                          id="signup-date-of-birth"
                          type="date"
                          autoComplete="bday"
                          value={dateOfBirth}
                          onChange={e => setDateOfBirth(e.target.value)}
                          max={new Date().toISOString().slice(0, 10)}
                          className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <button type="submit" disabled={loading || otp.length < 6 || (isNewUser && (!name.trim() || !gender))}
                  className="w-full bg-primary hover:bg-primary-dark text-white font-bold py-3.5 rounded-xl transition-all disabled:opacity-60 flex items-center justify-center gap-2 text-sm shadow-sm">
                  {loading ? <><Spinner /> Verifying...</> : 'Verify & Sign In'}
                </button>

                <button type="button" onClick={() => { setStep('email'); setOtp(''); setError(''); setCountdown(0); }}
                  className="w-full text-sm text-gray-400 hover:text-gray-600 py-2 transition-colors flex items-center justify-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                  Use a different email or phone
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

function OtpInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  function handleChange(i: number, e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, '');
    // Device autofill or paste into a single box can deliver all 6 digits at once
    if (raw.length > 1) {
      onChange(raw.slice(0, 6));
      const focusIdx = Math.min(raw.length, 5);
      setTimeout(() => (document.getElementById(`otp-${focusIdx}`) as HTMLInputElement)?.focus(), 0);
      return;
    }
    const digit = raw.slice(-1);
    const arr = value.split('');
    arr[i] = digit;
    onChange(arr.join('').slice(0, 6));
    if (digit && i < 5) (document.getElementById(`otp-${i + 1}`) as HTMLInputElement)?.focus();
  }

  function handleKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !value[i] && i > 0) (document.getElementById(`otp-${i - 1}`) as HTMLInputElement)?.focus();
  }

  function handlePaste(e: React.ClipboardEvent) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) { onChange(pasted); e.preventDefault();
      const focusIdx = Math.min(pasted.length, 5);
      setTimeout(() => (document.getElementById(`otp-${focusIdx}`) as HTMLInputElement)?.focus(), 0);
    }
  }

  return (
    <div className="flex gap-2 sm:gap-3 justify-between w-full">
      {Array.from({ length: 6 }).map((_, i) => (
        <input
          key={i} id={`otp-${i}`} type="text" inputMode="numeric" maxLength={6}
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          value={value[i] || ''}
          onChange={e => handleChange(i, e)}
          onKeyDown={e => handleKeyDown(i, e)}
          onPaste={handlePaste}
          autoFocus={i === 0}
          className="w-11 h-12 sm:w-13 sm:h-13 text-center text-lg font-black bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all text-gray-900"
        />
      ))}
    </div>
  );
}
