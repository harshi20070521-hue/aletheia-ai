import React, { useEffect, useState } from 'react';
import type { AuthUser } from '../types/research';

interface UserAvatarProps {
  user?: Pick<AuthUser, 'displayName' | 'fullName' | 'hasCustomAvatar' | 'avatarUrl'> | null;
  fallbackName?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function getDisplayInitial(name: string | undefined | null): string {
  const cleaned = (name || '').trim().replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mx\.)\s+/i, '');
  const first = cleaned.charAt(0).toUpperCase();
  return first || 'A';
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  user,
  fallbackName,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [user?.avatarUrl, user?.hasCustomAvatar]);

  const effectiveName = user?.displayName || user?.fullName || fallbackName || 'Researcher';
  const initial = getDisplayInitial(effectiveName);
  const showImage = Boolean(user?.hasCustomAvatar && user.avatarUrl && !imgFailed);

  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-[13px]'
      : size === 'lg'
        ? 'w-16 h-16 text-[24px]'
        : 'w-10 h-10 text-[15px]';

  if (showImage && user?.avatarUrl) {
    return (
      <span
        className={`inline-flex rounded-full border border-secondary/70 p-0.5 bg-surface-secondary/80 shrink-0 ${className}`}
      >
        <img
          src={user.avatarUrl}
          alt={effectiveName}
          onError={() => setImgFailed(true)}
          className={`${
            size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-15 h-15' : 'w-9 h-9'
          } rounded-full object-cover`}
        />
      </span>
    );
  }

  return (
    <span
      aria-label={effectiveName}
      className={`inline-flex items-center justify-center rounded-full border border-primary/55 bg-gradient-to-br from-deep-violet via-surface-glass to-surface-secondary text-secondary font-title font-semibold shadow-sm shrink-0 select-none ${dims} ${className}`}
    >
      {initial}
    </span>
  );
};
