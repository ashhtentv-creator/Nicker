import { useEffect, useState } from 'react';
import { fetchLegalDocument } from '../lib/api';
import type { LegalDocument, ViewRoute } from '../lib/types';
import { BrandHeader } from './PokeballLogo';
import { useToast } from './Toast';

interface LegalViewProps {
  kind: 'privacy' | 'terms';
  onNavigate: (route: ViewRoute) => void;
  onBackToPortal?: () => void;
}

export function LegalView({ kind, onNavigate, onBackToPortal }: LegalViewProps) {
  const toast = useToast();
  const [doc, setDoc] = useState<LegalDocument | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setFailed(false);

    fetchLegalDocument(kind)
      .then((data) => {
        if (!cancelled) {
          setDoc(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFailed(true);
          toast.error(err instanceof Error ? err.message : 'Unable to load document.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [kind, toast]);

  return (
    <div className="animate-pcc-fade w-full">
      <div className="mb-8 flex justify-center">
        <BrandHeader onClick={() => (onBackToPortal ? onBackToPortal() : onNavigate('login'))} />
      </div>

      <div className="mb-8 text-center">
        <h1 className="text-[30px] font-bold tracking-tight text-white">
          {kind === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
        </h1>
        <p className="mt-2 text-[14px] text-zinc-400 tabular-nums">
          Last updated: {doc?.lastUpdated ?? '2026-12-27'}
        </p>
      </div>

      {!doc && !failed && (
        <div className="space-y-6 py-4" aria-busy="true">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="space-y-2.5">
              <div className="h-5 w-44 rounded bg-zinc-800/80" />
              <div className="h-4 w-full rounded bg-zinc-900" />
              <div className="h-4 w-5/6 rounded bg-zinc-900" />
            </div>
          ))}
        </div>
      )}

      {doc && (
        <div className="space-y-7">
          {doc.sections.map((section) => (
            <section key={section.number}>
              <h2 className="text-[19px] font-semibold tracking-tight text-white">
                {section.number}. {section.heading}
              </h2>
              <p className="mt-2 text-[15px] leading-[1.65] text-zinc-400">{section.body}</p>
            </section>
          ))}
        </div>
      )}

      <div className="mt-10 space-y-3">
        {onBackToPortal ? (
          <button
            type="button"
            onClick={onBackToPortal}
            className="flex h-12 w-full cursor-pointer items-center justify-center rounded-lg bg-red-600 text-[15px] font-semibold text-white transition-colors hover:bg-red-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
          >
            Back to Home
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="flex h-12 w-full cursor-pointer items-center justify-center rounded-lg bg-zinc-100 text-[15px] font-semibold text-black transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
            >
              Back to Register
            </button>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="flex h-12 w-full cursor-pointer items-center justify-center rounded-lg border border-zinc-700 bg-transparent text-[15px] font-medium text-white transition-colors hover:border-zinc-500 hover:bg-zinc-900/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
            >
              Back to Login
            </button>
          </>
        )}
      </div>
    </div>
  );
}
