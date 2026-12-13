import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LogOut,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { AuthUser, NavRoute, NotificationItem, UserSettings } from '../types/research';
import { changePasswordApi, deleteAvatarApi, updateProfileApi, uploadAvatarApi } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { UserAvatar } from '../components/UserAvatar';

interface ProfileViewProps {
  user: AuthUser;
  settings: UserSettings;
  notifications: NotificationItem[];
  onUserUpdated: (user: AuthUser) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (route: NavRoute) => void;
  onLogout: () => void;
  onShowToast: (text: string, tone?: 'success' | 'error') => void;
}

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  settings,
  notifications,
  onUserUpdated,
  onMarkAllRead,
  onOpenMobileMenu,
  onNavigate,
  onLogout,
  onShowToast,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [specialization, setSpecialization] = useState(user.specialization);
  const [savingProfile, setSavingProfile] = useState(false);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    setDisplayName(user.displayName);
    setSpecialization(user.specialization);
  }, [user.displayName, user.specialization]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (displayName.trim().length < 2) {
      onShowToast('Display name must be at least 2 characters.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateProfileApi({
        displayName: displayName.trim(),
        specialization: specialization.trim(),
      });
      onUserUpdated(updated);
      onShowToast('Profile details updated');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ACCEPTED_TYPES.has(file.type)) {
      onShowToast('Please choose a JPEG, PNG, or WebP image file.', 'error');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onShowToast('Profile picture must be smaller than 2 MB.', 'error');
      return;
    }

    setUploadingAvatar(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });
      const updated = await uploadAvatarApi(dataUrl);
      onUserUpdated(updated);
      onShowToast('Profile picture updated');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Avatar upload failed.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const updated = await deleteAvatarApi();
      onUserUpdated(updated);
      onShowToast('Profile picture removed; dynamic initial avatar active');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to remove avatar.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      onShowToast('Enter your current and new password.', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      onShowToast('New passwords do not match.', 'error');
      return;
    }
    setUpdatingPassword(true);
    try {
      const msg = await changePasswordApi({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onShowToast(msg);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to update password.', 'error');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const joinedLabel = (() => {
    const dt = new Date(user.createdAt);
    return Number.isNaN(dt.getTime()) ? user.createdAt : dt.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  })();

  return (
    <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="My Profile"
        subtitle="Manage your researcher identity, custom avatar, account details, and password security."
        user={user}
        settings={settings}
        notifications={notifications}
        onMarkAllRead={onMarkAllRead}
        onOpenMobileMenu={onOpenMobileMenu}
        onNavigate={onNavigate}
        onLogout={onLogout}
      />

      {/* Profile Overview & Avatar Upload */}
      <section
        id="profile-edit-section"
        className="glass-panel rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-xl p-4 sm:p-6 flex flex-col gap-5 sm:gap-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-5 border-b border-outline/60 pb-5 sm:pb-6">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <UserAvatar user={user} size="lg" />
            <div className="min-w-0">
              <h2 className="font-headline text-[22px] sm:text-[24px] font-semibold text-on-surface leading-tight break-words">
                {user.displayName}
              </h2>
              <p className="font-body text-[13px] text-on-surface-muted break-all">{user.email}</p>
              <p className="font-mono text-[11px] text-secondary mt-1">
                Account created {joinedLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarSelected}
              className="hidden"
              aria-label="Upload profile picture"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-full border border-primary/50 bg-surface-secondary/80 px-4 py-2 font-label text-[13px] font-medium text-on-surface hover:border-primary hover:bg-deep-violet/70 disabled:opacity-50 transition-colors"
            >
              <Camera className="w-4 h-4 text-primary" />
              <span>
                {uploadingAvatar
                  ? 'Uploading...'
                  : user.hasCustomAvatar
                    ? 'Replace Picture'
                    : 'Upload Picture'}
              </span>
            </button>

            {user.hasCustomAvatar && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleRemoveAvatar}
                className="inline-flex items-center gap-1.5 rounded-full border border-error/45 bg-error/10 px-4 py-2 font-label text-[13px] font-medium text-error hover:bg-error/20 disabled:opacity-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                Display Name
              </span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                Email Address
              </span>
              <input
                type="email"
                readOnly
                value={user.email}
                className="rounded-lg border border-outline/70 bg-surface-secondary/50 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface-muted cursor-not-allowed"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-[12px] font-medium text-on-surface">
              Affiliation / Research Focus
            </span>
            <input
              type="text"
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              placeholder="e.g. Cognitive Architectures & Neuro-Symbolic Reasoning"
              className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface placeholder:text-on-surface-muted/50 focus:border-primary focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-2 font-label text-[13px] text-secondary hover:underline"
            >
              <History className="w-4 h-4" />
              <span>View Research History</span>
            </button>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-6 py-2.5 font-label text-[14px] font-semibold hover:bg-tertiary hover:text-on-tertiary disabled:opacity-50 transition-colors"
            >
              <UserCheck className="w-4 h-4" />
              <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Change Password & Session Security */}
      <section
        id="security-password-section"
        className="glass-panel rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-xl p-4 sm:p-6 flex flex-col gap-5"
      >
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-secondary shrink-0" />
          <h2 className="font-headline text-[21px] sm:text-[22px] font-semibold text-secondary">
            Account Security &amp; Password
          </h2>
        </div>

        <form onSubmit={handleChangePassword} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                Current Password
              </span>
              <div className="relative flex items-center">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-outline bg-surface-secondary/90 pl-3.5 pr-11 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2 p-2 text-on-surface-muted hover:text-on-surface"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                New Password
              </span>
              <div className="relative flex items-center">
                <input
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8+ chars, letters + number"
                  className="w-full rounded-lg border border-outline bg-surface-secondary/90 pl-3.5 pr-11 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2 p-2 text-on-surface-muted hover:text-on-surface"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                Confirm New Password
              </span>
              <input
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2.5 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 font-body text-[12px] text-on-surface-muted">
              <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
              <span>Changing your password revokes other active browser sessions.</span>
            </span>

            <button
              type="submit"
              disabled={updatingPassword}
              className="rounded-full border border-secondary/75 bg-surface-secondary/80 px-5 py-2 font-label text-[13px] font-medium text-secondary hover:bg-secondary/15 disabled:opacity-50 transition-colors"
            >
              {updatingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>

      {/* Sign Out Bar */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-full border border-error/45 bg-error/10 px-5 py-2 font-label text-[13px] font-medium text-error hover:bg-error/20 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out of Account</span>
        </button>
      </div>
    </div>
  );
};
