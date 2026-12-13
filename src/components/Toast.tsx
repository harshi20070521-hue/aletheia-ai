import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'success' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-md z-50 flex items-center gap-2.5 rounded-2xl sm:rounded-full border border-primary/45 bg-surface-secondary/95 backdrop-blur-xl px-4 py-2.5 shadow-xl text-on-surface"
    >
      {toast.tone === 'error' ? (
        <AlertCircle className="w-4 h-4 text-error shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
      )}
      <span className="font-label text-[13px] leading-snug break-words">{toast.text}</span>
    </div>
  );
};
