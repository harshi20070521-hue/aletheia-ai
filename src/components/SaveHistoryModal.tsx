import React, { useEffect } from 'react';
import { ArrowRight, Lock, X } from 'lucide-react';

interface SaveHistoryModalProps {
  open: boolean;
  reason?: string | null;
  hasActiveGuestResearch?: boolean;
  onSignInSignUp: () => void;
  onDismiss: () => void;
}

export const SaveHistoryModal: React.FC<SaveHistoryModalProps> = ({
  open,
  reason = null,
  hasActiveGuestResearch = false,
  onSignInSignUp,
  onDismiss,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-history-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      {/* Dimmed cosmic backdrop */}
      <div
        onClick={onDismiss}
        aria-hidden="true"
        className="fixed inset-0 bg-[#06030C]/75 backdrop-blur-sm"
      />

      {/* Translucent Cosmic Glass Modal matching Reference 1 */}
      <div className="relative z-10 w-full max-w-[400px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-[#8B5CF6]/45 aletheia-glass-card backdrop-blur-2xl p-5 sm:p-7 text-center shadow-[0_24px_70px_rgba(6,3,14,0.85),0_0_40px_rgba(139,92,246,0.2)]">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close popup"
          className="absolute top-3 right-3 inline-flex items-center justify-center w-10 h-10 rounded-full text-[#C5B8D6] hover:text-[#FFF4DF] hover:bg-[#2B174A]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Golden Circular Lock Icon */}
        <div className="mx-auto mb-4 sm:mb-5 w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-[#F3D6A0]/70 bg-gradient-to-b from-[#3B265B]/80 to-[#1C1030]/90 flex items-center justify-center shadow-[0_0_24px_rgba(243,214,160,0.28)]">
          <Lock className="w-5 h-5 sm:w-6 sm:h-6 text-[#F3D6A0]" />
        </div>

        <h2
          id="save-history-modal-title"
          className="font-title text-[20px] sm:text-[22px] leading-snug font-semibold text-[#FFF4DF] px-4 sm:px-0"
        >
          Save Your Research History
        </h2>

        <p className="font-body text-[14px] text-[#C5B8D6] mt-2 sm:mt-2.5 leading-relaxed">
          {reason ||
            'Create an account to save your queries, reports, and discoveries, and access them anytime.'}
        </p>

        {hasActiveGuestResearch && (
          <p className="mt-3 rounded-lg border border-[#F3D6A0]/30 bg-[#1C1030]/70 px-3 py-2 font-body text-[12px] text-[#F3D6A0]">
            Your active research session will be automatically saved to your account after you sign in.
          </p>
        )}

        <div className="mt-5 sm:mt-6 flex flex-col gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onSignInSignUp}
            className="aletheia-purple-cta w-full inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 min-h-[44px] font-label text-[15px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
          >
            <span>Sign In / Sign Up</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="w-full inline-flex items-center justify-center rounded-full border border-[#C5B8D6]/30 bg-[#130A22]/70 hover:bg-[#1C1030] hover:border-[#C4B5FD]/50 px-6 py-2.5 min-h-[44px] font-label text-[14px] font-medium text-[#C5B8D6] hover:text-[#FFF4DF] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
          >
            Not Now
          </button>
        </div>
      </div>
    </div>
  );
};
