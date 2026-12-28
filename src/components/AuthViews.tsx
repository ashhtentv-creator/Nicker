import { type FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  checkUsernameAvailability,
  confirmPasswordReset,
  generateStrongPassword,
  loginAccount,
  registerAccount,
  requestPasswordReset,
} from '../lib/api';
import type { RegisterDraft, UserProfile, ViewRoute } from '../lib/types';
import { BrandHeader } from './PokeballLogo';
import { useToast } from './Toast';
import { VerificationWidget } from './VerificationWidget';

interface AuthFooterProps {
  onNavigate: (route: ViewRoute) => void;
}

export function AuthFooter({ onNavigate }: AuthFooterProps) {
  return (
    <footer className="mt-10 border-t border-zinc-900 pt-6 text-center">
      <div className="flex items-center justify-center gap-3 text-[13px] text-zinc-400">
        <button
          type="button"
          onClick={() => onNavigate('privacy')}
          className="cursor-pointer transition-colors hover:text-white focus:outline-none focus-visible:underline"
        >
          Privacy Policy
        </button>
        <span className="text-zinc-700" aria-hidden="true">
          •
        </span>
        <button
          type="button"
          onClick={() => onNavigate('terms')}
          className="cursor-pointer transition-colors hover:text-white focus:outline-none focus-visible:underline"
        >
          Terms of Service
        </button>
      </div>
      <p className="mt-3 text-[12px] text-zinc-500">
        <span className="text-zinc-300">PokemonCC</span>
        <span className="text-red-500">.xyz</span>
      </p>
    </footer>
  );
}

interface CustomCheckboxProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}

function CustomCheckbox({ id, checked, onChange, children }: CustomCheckboxProps) {
  return (
    <div className="inline-flex min-h-[40px] items-center gap-2.5">
      <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer h-5 w-5 cursor-pointer appearance-none rounded-[4px] border border-zinc-600 bg-[#0d0d10] transition-colors checked:border-red-600 checked:bg-red-600 hover:border-zinc-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
        />
        <Check
          className={`pointer-events-none absolute h-3.5 w-3.5 stroke-[3] text-white transition-opacity ${
            checked ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />
      </div>
      <label htmlFor={id} className="cursor-pointer select-none text-[14px] text-zinc-200">
        {children}
      </label>
    </div>
  );
}

interface LoginViewProps {
  onSuccess: (user: UserProfile) => void;
  onNavigate: (route: ViewRoute) => void;
}

export function LoginView({ onSuccess, onNavigate }: LoginViewProps) {
  const toast = useToast();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const isReady = identifier.trim().length > 0 && password.length > 0 && Boolean(verificationToken) && !submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!verificationToken) {
      toast.error('Please complete the verification check first.');
      return;
    }

    setSubmitting(true);

    try {
      const result = await loginAccount({
        identifier: identifier.trim(),
        password,
        rememberMe,
        verificationToken,
      });
      onSuccess(result.user);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
      // Verification tokens are single-use on the server
      setResetSignal((prev) => prev + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-pcc-fade w-full">
      <div className="mb-8 flex justify-center">
        <BrandHeader onClick={() => onNavigate('login')} />
      </div>

      <div className="mb-7 text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-white">
          Login to your account
        </h1>
        <p className="mt-2 text-[15px] text-zinc-400">
          Enter your username or email to continue
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="login-identifier" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Username or email <span className="ml-0.5 text-red-500">*</span>
          </label>
          <input
            id="login-identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="username or email"
            className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] px-3.5 text-[15px] text-white placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Password <span className="ml-0.5 text-red-500">*</span>
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] pl-3.5 pr-12 text-[15px] text-white placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition-colors hover:text-white focus:outline-none focus-visible:text-white"
            >
              {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-0.5">
          <CustomCheckbox id="login-remember" checked={rememberMe} onChange={setRememberMe}>
            Remember me
          </CustomCheckbox>

          <button
            type="button"
            onClick={() => onNavigate('forgot')}
            className="min-h-[40px] cursor-pointer whitespace-nowrap text-[14px] text-zinc-400 transition-colors hover:text-white focus:outline-none focus-visible:underline"
          >
            Forgot password
          </button>
        </div>

        <VerificationWidget
          resetSignal={resetSignal}
          onVerified={setVerificationToken}
          onOpenPrivacy={() => onNavigate('privacy')}
        />

        <button
          type="submit"
          disabled={!isReady}
          className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709] ${
            isReady
              ? 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
              : 'cursor-not-allowed bg-zinc-700/80 text-zinc-300'
          }`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? 'Signing in...' : 'Login'}</span>
        </button>
      </form>

      <p className="mt-6 text-center text-[14px] text-zinc-300">
        Don&apos;t have an account?{' '}
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="cursor-pointer font-medium text-white underline decoration-zinc-400 underline-offset-4 transition-colors hover:text-red-400 hover:decoration-red-400 focus:outline-none focus-visible:text-red-400"
        >
          Sign up
        </button>
      </p>

      <AuthFooter onNavigate={onNavigate} />
    </div>
  );
}

interface RegisterViewProps {
  draft: RegisterDraft;
  onDraftChange: (draft: RegisterDraft) => void;
  onSuccess: (user: UserProfile) => void;
  onNavigate: (route: ViewRoute) => void;
}

export function RegisterView({
  draft,
  onDraftChange,
  onSuccess,
  onNavigate,
}: RegisterViewProps) {
  const toast = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');

  const trimmedUsername = draft.username.trim().toLowerCase();
  const passwordsMatch =
    draft.password.length >= 8 &&
    draft.confirmPassword.length > 0 &&
    draft.password === draft.confirmPassword;

  useEffect(() => {
    if (!trimmedUsername) {
      setUsernameStatus('idle');
      return;
    }

    if (!/^[a-z0-9_]{3,24}$/.test(trimmedUsername)) {
      setUsernameStatus('invalid');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(trimmedUsername);
        if (cancelled) {
          return;
        }
        if (res.valid === false) {
          setUsernameStatus('invalid');
        } else {
          setUsernameStatus(res.available ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus('idle');
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedUsername]);

  const handleGeneratePassword = () => {
    const generated = generateStrongPassword(16);
    onDraftChange({
      ...draft,
      password: generated,
      confirmPassword: generated,
    });
    setShowPassword(true);
    setShowConfirm(true);
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(generated).then(
        () => {
          setCopiedNotice(true);
          toast.success('Strong password generated & copied.');
          window.setTimeout(() => setCopiedNotice(false), 2200);
        },
        () => {
          // Clipboard permission may be restricted inside sandboxed frames
        }
      );
    }
  };

  const isReady =
    /^[a-z0-9_]{3,24}$/.test(trimmedUsername) &&
    usernameStatus !== 'taken' &&
    passwordsMatch &&
    draft.acceptedTerms &&
    Boolean(verificationToken) &&
    !submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!verificationToken) {
      toast.error('Please complete the verification check first.');
      return;
    }
    if (draft.password !== draft.confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    if (!draft.acceptedTerms) {
      toast.error('You must accept the Terms of Service and Privacy Policy.');
      return;
    }

    setSubmitting(true);

    try {
      const result = await registerAccount({
        username: trimmedUsername,
        password: draft.password,
        confirmPassword: draft.confirmPassword,
        acceptedTerms: draft.acceptedTerms,
        verificationToken,
        referralCode: draft.referralCode?.trim() || undefined,
      });
      onSuccess(result.user);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create your account.');
      setResetSignal((prev) => prev + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-pcc-fade w-full">
      <div className="mb-8 flex justify-center">
        <BrandHeader onClick={() => onNavigate('login')} />
      </div>

      <div className="mb-7 text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-white">
          Create your account
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">
          Pick a username and password.
          <br />
          No email verification needed.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="register-username" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Username <span className="ml-0.5 text-red-500">*</span>
          </label>
          <input
            id="register-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={draft.username}
            onChange={(e) => onDraftChange({ ...draft, username: e.target.value.toLowerCase() })}
            placeholder="trainer_42"
            className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] px-3.5 text-[15px] text-white placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
          />
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
            <span className="text-zinc-400">3–24 characters · lowercase letters, numbers, underscore</span>
            {usernameStatus === 'checking' && (
              <span className="shrink-0 text-zinc-400">Checking...</span>
            )}
            {usernameStatus === 'available' && (
              <span className="shrink-0 font-medium text-white">Available</span>
            )}
            {usernameStatus === 'taken' && (
              <span className="shrink-0 font-medium text-red-400">Taken</span>
            )}
            {usernameStatus === 'invalid' && (
              <span className="shrink-0 font-medium text-red-400">Invalid</span>
            )}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="register-password" className="text-[14px] font-medium text-zinc-100">
              Password <span className="ml-0.5 text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={handleGeneratePassword}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded text-[13px] text-zinc-300 transition-colors hover:text-white focus:outline-none focus-visible:underline"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copiedNotice ? 'Generated & copied' : 'Generate Password'}</span>
            </button>
          </div>
          <div className="relative">
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={draft.password}
              onChange={(e) => onDraftChange({ ...draft, password: e.target.value })}
              placeholder="Enter your password"
              className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] pl-3.5 pr-12 text-[15px] text-white placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition-colors hover:text-white focus:outline-none focus-visible:text-white"
            >
              {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="register-confirm" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Confirm Password <span className="ml-0.5 text-red-500">*</span>
          </label>
          <div className="relative">
            <input
              id="register-confirm"
              name="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={draft.confirmPassword}
              onChange={(e) => onDraftChange({ ...draft, confirmPassword: e.target.value })}
              placeholder="Confirm your password"
              className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] pl-3.5 pr-12 text-[15px] text-white placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition-colors hover:text-white focus:outline-none focus-visible:text-white"
            >
              {showConfirm ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
          {draft.confirmPassword.length > 0 && draft.password !== draft.confirmPassword && (
            <p className="mt-1.5 text-[12px] text-red-400">Passwords do not match.</p>
          )}
          {draft.password.length > 0 && draft.password.length < 8 && (
            <p className="mt-1.5 text-[12px] text-zinc-400">Use at least 8 characters.</p>
          )}
        </div>

        <div>
          <label htmlFor="register-referral" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Referral Code <span className="ml-1 text-[12px] font-normal text-zinc-400">(optional)</span>
          </label>
          <input
            id="register-referral"
            name="referralCode"
            type="text"
            autoCapitalize="characters"
            spellCheck={false}
            value={draft.referralCode ?? ''}
            onChange={(e) =>
              onDraftChange({ ...draft, referralCode: e.target.value.toUpperCase().slice(0, 32) })
            }
            placeholder="PCC-XXXXXX"
            className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] px-3.5 font-mono text-[14px] tracking-wide text-white uppercase placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
          />
        </div>

        <div className="pt-0.5">
          <CustomCheckbox
            id="register-terms"
            checked={draft.acceptedTerms}
            onChange={(checked) => onDraftChange({ ...draft, acceptedTerms: checked })}
          >
            <span>
              I accept{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('terms');
                }}
                className="cursor-pointer underline decoration-zinc-400 underline-offset-4 transition-colors hover:text-red-400 hover:decoration-red-400"
              >
                Terms
              </button>{' '}
              &amp;{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('privacy');
                }}
                className="cursor-pointer underline decoration-zinc-400 underline-offset-4 transition-colors hover:text-red-400 hover:decoration-red-400"
              >
                Privacy
              </button>{' '}
              <span className="text-red-500">*</span>
            </span>
          </CustomCheckbox>
        </div>

        <VerificationWidget
          resetSignal={resetSignal}
          onVerified={setVerificationToken}
          onOpenPrivacy={() => onNavigate('privacy')}
        />

        <button
          type="submit"
          disabled={!isReady}
          className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709] ${
            isReady
              ? 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
              : 'cursor-not-allowed bg-zinc-700/80 text-zinc-300'
          }`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
        </button>
      </form>

      <p className="mt-6 text-center text-[14px] text-zinc-300">
        Already have an account?{' '}
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="cursor-pointer font-medium text-white underline decoration-zinc-400 underline-offset-4 transition-colors hover:text-red-400 hover:decoration-red-400 focus:outline-none focus-visible:text-red-400"
        >
          Sign in
        </button>
      </p>

      <AuthFooter onNavigate={onNavigate} />
    </div>
  );
}

interface ForgotPasswordViewProps {
  onNavigate: (route: ViewRoute) => void;
}

export function ForgotPasswordView({ onNavigate }: ForgotPasswordViewProps) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const isReady = email.trim().includes('@') && Boolean(verificationToken) && !submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!verificationToken) {
      toast.error('Please complete the verification check first.');
      return;
    }

    setSubmitting(true);

    try {
      const res = await requestPasswordReset({
        email: email.trim(),
        verificationToken,
      });
      toast.success(res.message);
      setEmail('');
      setResetSignal((prev) => prev + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send reset request.');
      setResetSignal((prev) => prev + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-pcc-fade w-full">
      <div className="mb-8 flex justify-center">
        <BrandHeader onClick={() => onNavigate('login')} />
      </div>

      <div className="mb-7 text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-white">
          Forgot your password?
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">
          Enter your email address and we&apos;ll send you a link to reset your password
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="forgot-email" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Email <span className="ml-0.5 text-red-500">*</span>
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email address"
            className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] px-3.5 text-[15px] text-white placeholder-zinc-500 transition-colors hover:border-zinc-700 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
          />
        </div>

        <VerificationWidget
          resetSignal={resetSignal}
          onVerified={setVerificationToken}
          onOpenPrivacy={() => onNavigate('privacy')}
        />

        <button
          type="submit"
          disabled={!isReady}
          className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709] ${
            isReady
              ? 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
              : 'cursor-not-allowed bg-zinc-700/80 text-zinc-300'
          }`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? 'Sending...' : 'Send Reset Link'}</span>
        </button>
      </form>

      <p className="mt-6 text-center text-[14px] text-zinc-300">
        Remember your password?{' '}
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="cursor-pointer font-medium text-white underline decoration-zinc-400 underline-offset-4 transition-colors hover:text-red-400 hover:decoration-red-400 focus:outline-none focus-visible:text-red-400"
        >
          Back to sign in
        </button>
      </p>

      <AuthFooter onNavigate={onNavigate} />
    </div>
  );
}

interface ResetPasswordViewProps {
  token: string;
  onResetComplete: (message: string) => void;
  onNavigate: (route: ViewRoute) => void;
}

export function ResetPasswordView({ token, onResetComplete, onNavigate }: ResetPasswordViewProps) {
  const toast = useToast();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isReady = newPassword.length >= 8 && newPassword === confirmPassword && !submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await confirmPasswordReset({ token, newPassword, confirmPassword });
      onResetComplete(res.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-pcc-fade w-full">
      <div className="mb-8 flex justify-center">
        <BrandHeader onClick={() => onNavigate('login')} />
      </div>

      <div className="mb-7 text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-white">
          Set a new password
        </h1>
        <p className="mt-2 text-[15px] text-zinc-400">
          Choose a strong password for your PokemonCC.xyz account
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="reset-password" className="mb-2 block text-[14px] font-medium text-zinc-100">
            New Password <span className="ml-0.5 text-red-500">*</span>
          </label>
          <div className="relative">
            <input
              id="reset-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
              className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] pl-3.5 pr-12 text-[15px] text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="reset-confirm" className="mb-2 block text-[14px] font-medium text-zinc-100">
            Confirm New Password <span className="ml-0.5 text-red-500">*</span>
          </label>
          <input
            id="reset-confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="h-12 w-full rounded-lg border border-zinc-800 bg-[#0d0d10] px-3.5 text-[15px] text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500/40"
          />
        </div>

        <button
          type="submit"
          disabled={!isReady}
          className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition-all duration-150 ${
            isReady
              ? 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
              : 'cursor-not-allowed bg-zinc-700/80 text-zinc-300'
          }`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? 'Updating...' : 'Update Password'}</span>
        </button>
      </form>

      <p className="mt-6 text-center text-[14px] text-zinc-300">
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="cursor-pointer font-medium text-white underline decoration-zinc-400 underline-offset-4 hover:text-red-400"
        >
          Back to sign in
        </button>
      </p>

      <AuthFooter onNavigate={onNavigate} />
    </div>
  );
}
