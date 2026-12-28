import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, RotateCw, ShieldCheck } from 'lucide-react';
import { solveHumanVerification } from '../lib/api';

interface VerificationWidgetProps {
  resetSignal: number;
  onVerified: (token: string | null) => void;
  onOpenPrivacy: () => void;
}

type WidgetState = 'verifying' | 'success' | 'error';

export function VerificationWidget({
  resetSignal,
  onVerified,
  onOpenPrivacy,
}: VerificationWidgetProps) {
  const [state, setState] = useState<WidgetState>('verifying');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showHelp, setShowHelp] = useState(false);

  const runChallenge = useCallback(async () => {
    setState('verifying');
    setErrorMsg('');
    onVerified(null);

    try {
      const startedAt = Date.now();
      const result = await solveHumanVerification();
      // Brief minimum pacing so the transition feels deliberate and legible
      const elapsed = Date.now() - startedAt;
      if (elapsed < 420) {
        await new Promise((resolve) => setTimeout(resolve, 420 - elapsed));
      }
      setState('success');
      onVerified(result.verificationToken);
    } catch (err) {
      setState('error');
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
      onVerified(null);
    }
  }, [onVerified]);

  useEffect(() => {
    let active = true;
    const execute = async () => {
      if (!active) {
        return;
      }
      await runChallenge();
    };
    void execute();
    return () => {
      active = false;
    };
    // Re-run whenever parent increments resetSignal (e.g., after failed submit or view switch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  return (
    <div className="space-y-1.5">
      <div
        className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-md border border-zinc-600/80 bg-[#1a1a1d] px-4 py-3 text-white transition-colors"
        role="status"
        aria-live="polite"
      >
        {/* Left status indicator */}
        <div className="flex min-w-0 items-center gap-3">
          {state === 'verifying' && (
            <>
              <div className="relative h-7 w-7 shrink-0" aria-hidden="true">
                <svg className="animate-pcc-spin h-7 w-7" viewBox="0 0 32 32" fill="none">
                  {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, idx) => {
                    const rad = (angle * Math.PI) / 180;
                    const cx = 16 + Math.cos(rad) * 11;
                    const cy = 16 + Math.sin(rad) * 11;
                    const opacity = 0.25 + (idx / 7) * 0.75;
                    return (
                      <circle
                        key={angle}
                        cx={cx}
                        cy={cy}
                        r="2.2"
                        fill={idx >= 6 ? '#ef4444' : '#ffffff'}
                        fillOpacity={opacity}
                      />
                    );
                  })}
                </svg>
              </div>
              <span className="truncate text-[15px] font-medium text-zinc-100">Verifying...</span>
            </>
          )}

          {state === 'success' && (
            <>
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-sm"
                aria-hidden="true"
              >
                <Check className="h-4.5 w-4.5 stroke-[3]" />
              </div>
              <span className="truncate text-[15px] font-medium text-white">Success!</span>
            </>
          )}

          {state === 'error' && (
            <button
              type="button"
              onClick={() => void runChallenge()}
              className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-left text-[14px] font-medium text-red-400 transition-colors hover:text-red-300 focus:outline-none focus-visible:underline"
            >
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span className="truncate">{errorMsg || 'Tap to retry'}</span>
              <RotateCw className="h-4 w-4 shrink-0" />
            </button>
          )}
        </div>

        {/* Right brand verification badge */}
        <div className="flex shrink-0 flex-col items-end justify-center leading-tight">
          <div className="flex items-center gap-1.5 text-zinc-100">
            <ShieldCheck className="h-4.5 w-4.5 text-red-500" aria-hidden="true" />
            <span className="font-display text-[11px] font-bold tracking-[0.06em] text-white">
              PCC SHIELD
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="cursor-pointer underline decoration-zinc-500 underline-offset-2 transition-colors hover:text-white focus:outline-none focus-visible:text-white"
            >
              Privacy
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              className="cursor-pointer underline decoration-zinc-500 underline-offset-2 transition-colors hover:text-white focus:outline-none focus-visible:text-white"
            >
              Help
            </button>
          </div>
        </div>
      </div>

      {showHelp && (
        <p className="rounded-md border border-zinc-800 bg-[#111114] px-3 py-2 text-[12px] leading-relaxed text-zinc-400">
          Your browser solves a brief one-time cryptographic challenge issued by the PokemonCC.xyz API to block automated login abuse.
          {state === 'error' && ' Click the error message above to request a new challenge.'}
        </p>
      )}
    </div>
  );
}
