import { useCallback, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { ShieldCheck, UserCheck, Zap, RefreshCw } from 'lucide-react';
import type { AutonomyMode, SystemInfoResponse } from '../types';

interface HeaderProps {
  autonomyMode: AutonomyMode;
  onChangeAutonomyMode: (mode: AutonomyMode) => void;
  systemInfo: SystemInfoResponse | null;
  onRefresh: () => void;
  isRefreshing: boolean;
}

const AUTONOMY_OPTIONS: Array<{
  mode: AutonomyMode;
  label: string;
  title: string;
  icon: typeof UserCheck;
}> = [
  {
    mode: 'HUMAN_APPROVAL_REQUIRED',
    label: 'Human Approval Required',
    title: 'Every case pauses for human approval before final status execution',
    icon: UserCheck
  },
  {
    mode: 'EXCEPTION_ONLY',
    label: 'Exception Only',
    title: 'Clean low-risk cases auto-approve; risks, conflicts, or failures pause for human review',
    icon: Zap
  }
];

export function Header({
  autonomyMode,
  onChangeAutonomyMode,
  systemInfo,
  onRefresh,
  isRefreshing
}: HeaderProps) {
  const providerLabel =
    systemInfo?.activeProviderMode === 'openai'
      ? 'OpenAI live'
      : systemInfo?.activeProviderMode === 'gemini'
        ? 'Gemini live'
        : 'Mock AI';

  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<AutonomyMode, HTMLButtonElement | null>>({
    HUMAN_APPROVAL_REQUIRED: null,
    EXCEPTION_ONLY: null
  });

  const syncThumb = useCallback(() => {
    const track = trackRef.current;
    const activeBtn = btnRefs.current[autonomyMode];
    if (!track || !activeBtn) return;
    track.style.setProperty('--thumb-x', `${activeBtn.offsetLeft}px`);
    track.style.setProperty('--thumb-w', `${activeBtn.offsetWidth}px`);
  }, [autonomyMode]);

  useLayoutEffect(() => {
    syncThumb();
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncThumb());
    observer.observe(track);
    return () => observer.disconnect();
  }, [syncThumb]);

  const handleSegmentKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % AUTONOMY_OPTIONS.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + AUTONOMY_OPTIONS.length) % AUTONOMY_OPTIONS.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = AUTONOMY_OPTIONS.length - 1;
    }
    if (nextIndex === -1) return;
    e.preventDefault();
    const nextOption = AUTONOMY_OPTIONS[nextIndex];
    onChangeAutonomyMode(nextOption.mode);
    btnRefs.current[nextOption.mode]?.focus();
  };

  return (
    <header className="app-header">
      <div className="brand-group">
        <div className="brand-mark" aria-hidden="true">
          <ShieldCheck size={16} strokeWidth={2} />
        </div>
        <h1 className="brand-title">
          Onboarding Case Reviewer
          <span className="brand-env">Synthetic data</span>
        </h1>
      </div>

      <div className="header-controls">
        <div
          ref={trackRef}
          className={`autonomy-switch ${autonomyMode === 'EXCEPTION_ONLY' ? 'mode-exception' : ''}`}
          role="radiogroup"
          aria-label="Autonomy Mode"
        >
          <span className="autonomy-thumb" aria-hidden="true" />
          {AUTONOMY_OPTIONS.map((opt, idx) => {
            const Icon = opt.icon;
            const isActive = autonomyMode === opt.mode;
            return (
              <button
                key={opt.mode}
                ref={(el) => {
                  btnRefs.current[opt.mode] = el;
                }}
                type="button"
                role="radio"
                aria-checked={isActive}
                tabIndex={isActive ? 0 : -1}
                className={`autonomy-btn ${isActive ? 'active' : ''}`}
                onClick={() => onChangeAutonomyMode(opt.mode)}
                onKeyDown={(e) => handleSegmentKeyDown(e, idx)}
                title={opt.title}
              >
                <Icon size={13} strokeWidth={2} aria-hidden="true" />
                {opt.label}
              </button>
            );
          })}
        </div>
        <span className="sr-only" aria-live="polite">
          Autonomy mode set to {autonomyMode === 'EXCEPTION_ONLY' ? 'Exception Only' : 'Human Approval Required'}
        </span>

        <span
          className="provider-note"
          title={`Configured LLM_MODE=${systemInfo?.configuredLlmMode ?? 'auto'} • Retries=${systemInfo?.maxRetries ?? 2}`}
        >
          <span
            className={`status-dot ${systemInfo?.activeProviderMode === 'mock' ? 'blue' : 'emerald'}`}
            aria-hidden="true"
          />
          {providerLabel}
        </span>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Refresh cases and audit trail"
        >
          <RefreshCw size={14} className={isRefreshing ? 'spin' : ''} aria-hidden="true" />
          Refresh
        </button>
      </div>
    </header>
  );
}
