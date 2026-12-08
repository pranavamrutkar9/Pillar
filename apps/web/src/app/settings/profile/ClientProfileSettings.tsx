"use client";

import { useState, useEffect } from "react";
import { useSession, SessionProvider } from "next-auth/react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
} from "lucide-react";
import {
  claimHandle,
  getMe,
  getPrivacy,
  renameHandle,
  setProfileVisibility,
  updateMe,
} from "../../../actions/profileActions";
import ProfilePrivacyCard from "../../../components/settings/ProfilePrivacyCard";
import {
  validateHandleFormatClient,
  type ProjectPrivacyRecord,
  type ProjectPrivacyUpdatePayload,
  type UserMeRecord,
} from "../../../lib/profilePrivacy";

interface ClientProfileSettingsProps {
  sessionToken?: string;
  initialProfile?: UserMeRecord | null;
  initialPrivacy?: ProjectPrivacyRecord[];
  initialLoadError?: string | null;
}

function ProfileSettingsForm({
  sessionToken: _sessionToken,
  initialProfile = null,
  initialPrivacy = [],
  initialLoadError = null,
}: ClientProfileSettingsProps) {
  const { data: session, status: sessionStatus, update } = useSession();
  const router = useRouter();

  const [profileData, setProfileData] = useState<UserMeRecord | null>(initialProfile);
  const [privacyItems, setPrivacyItems] = useState<ProjectPrivacyRecord[]>(initialPrivacy);
  const [prevInitialProfile, setPrevInitialProfile] = useState(initialProfile);
  const [prevInitialPrivacy, setPrevInitialPrivacy] = useState(initialPrivacy);

  if (initialProfile !== prevInitialProfile) {
    setPrevInitialProfile(initialProfile);
    if (initialProfile) {
      setProfileData(initialProfile);
    }
  }
  if (initialPrivacy !== prevInitialPrivacy) {
    setPrevInitialPrivacy(initialPrivacy);
    setPrivacyItems(initialPrivacy);
  }
  const [isLoadingInitial, setIsLoadingInitial] = useState(!initialProfile);
  const [loadError, setLoadError] = useState<string | null>(initialLoadError);

  const [name, setName] = useState(
    initialProfile?.name ?? initialProfile?.username ?? session?.user?.name ?? ""
  );
  const [avatarUrl, setAvatarUrl] = useState(
    initialProfile?.avatarUrl ?? session?.user?.image ?? ""
  );
  const [isEditingAccount, setIsEditingAccount] = useState(false);
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [handleInput, setHandleInput] = useState("");
  const [isClaimingHandle, setIsClaimingHandle] = useState(false);
  const [renameInput, setRenameInput] = useState("");
  const [showRenameConfirm, setShowRenameConfirm] = useState(false);
  const [isRenamingHandle, setIsRenamingHandle] = useState(false);
  const [handleError, setHandleError] = useState<string | null>(null);
  const [handleSuccess, setHandleSuccess] = useState<string | null>(null);

  const [showPublicConfirm, setShowPublicConfirm] = useState(false);
  const [isTogglingPublic, setIsTogglingPublic] = useState(false);
  const [publicToggleFeedback, setPublicToggleFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const sessionUserKey = session?.user?.id || session?.user?.email || null;

  useEffect(() => {
    if (initialProfile) {
      setIsLoadingInitial(false);
      return;
    }
    if (sessionStatus === "loading") return;
    if (!sessionUserKey) {
      setIsLoadingInitial(false);
      return;
    }

    let cancelled = false;
    const loadAll = async () => {
      setIsLoadingInitial(true);
      setLoadError(null);
      try {
        const [meRes, privacyRes] = await Promise.all([getMe(), getPrivacy()]);
        if (cancelled) return;
        if (!meRes.success) {
          setLoadError(meRes.error);
          return;
        }
        setProfileData(meRes.data);
        setName(meRes.data.name ?? meRes.data.username ?? "");
        setAvatarUrl(meRes.data.avatarUrl ?? "");
        if (privacyRes.success) {
          setPrivacyItems(Array.isArray(privacyRes.data) ? privacyRes.data : []);
        } else {
          setLoadError(privacyRes.error);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load profile settings.");
      } finally {
        if (!cancelled) setIsLoadingInitial(false);
      }
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [initialProfile, sessionStatus, sessionUserKey]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingAccount(true);
    setAccountFeedback(null);
    try {
      const trimmedAvatar = avatarUrl.trim();
      const res = await updateMe({
        name: name.trim(),
        avatarUrl: trimmedAvatar.length > 0 ? trimmedAvatar : null,
      });
      if (!res.success) {
        setAccountFeedback({ type: "error", message: res.error });
        return;
      }
      const updated = res.data;
      setProfileData(updated);
      setName(updated.name ?? updated.username ?? "");
      setAvatarUrl(updated.avatarUrl ?? "");
      await update({ name: updated.name, image: updated.avatarUrl || null });
      setAccountFeedback({ type: "success", message: "Profile updated successfully." });
      setIsEditingAccount(false);
      router.refresh();
    } catch (err: unknown) {
      setAccountFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to update profile.",
      });
    } finally {
      setIsSavingAccount(false);
    }
  };

  const handleFormatCheck = validateHandleFormatClient(handleInput);
  const renameFormatCheck = validateHandleFormatClient(renameInput);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHandleError(null);
    setHandleSuccess(null);

    if (!handleFormatCheck.valid) {
      setHandleError(handleFormatCheck.error || "Invalid handle format.");
      return;
    }

    setIsClaimingHandle(true);
    try {
      const res = await claimHandle(handleFormatCheck.normalized);
      if (!res.success) {
        setHandleError(res.error);
        return;
      }
      const updated = res.data;
      setProfileData(updated);
      setHandleInput("");
      setHandleSuccess(`Claimed handle /${updated.username}.`);
      router.refresh();
    } catch (err: unknown) {
      setHandleError(err instanceof Error ? err.message : "Failed to claim handle.");
    } finally {
      setIsClaimingHandle(false);
    }
  };

  const handleRequestRename = (e: React.FormEvent) => {
    e.preventDefault();
    setHandleError(null);
    setHandleSuccess(null);

    if (!renameFormatCheck.valid) {
      setHandleError(renameFormatCheck.error || "Invalid handle format.");
      return;
    }

    if (profileData?.username && renameFormatCheck.normalized === profileData.username) {
      setHandleError("Enter a different handle from your current one.");
      return;
    }

    setShowRenameConfirm(true);
  };

  const handleConfirmRename = async () => {
    if (!renameFormatCheck.valid || isRenamingHandle) return;
    setIsRenamingHandle(true);
    setHandleError(null);
    setHandleSuccess(null);
    try {
      const res = await renameHandle(renameFormatCheck.normalized);
      if (!res.success) {
        setHandleError(res.error);
        setShowRenameConfirm(false);
        return;
      }
      const updated = res.data;
      setProfileData(updated);
      setRenameInput("");
      setShowRenameConfirm(false);
      setHandleSuccess(`Renamed handle to /${updated.username}.`);
      router.refresh();
    } catch (err: unknown) {
      setHandleError(err instanceof Error ? err.message : "Failed to rename handle.");
      setShowRenameConfirm(false);
    } finally {
      setIsRenamingHandle(false);
    }
  };

  const handleTogglePublicClick = async () => {
    if (!profileData?.hasValidHandle || isTogglingPublic) return;
    setPublicToggleFeedback(null);

    if (!profileData.isProfilePublic) {
      setShowPublicConfirm(true);
      return;
    }

    setIsTogglingPublic(true);
    try {
      const res = await setProfileVisibility(false);
      if (!res.success) {
        setPublicToggleFeedback({ type: "error", message: res.error });
        return;
      }
      setProfileData(res.data);
      setShowPublicConfirm(false);
      setPublicToggleFeedback({
        type: "success",
        message: "Your public profile is now private.",
      });
      router.refresh();
    } catch (err: unknown) {
      setPublicToggleFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to turn off public profile.",
      });
    } finally {
      setIsTogglingPublic(false);
    }
  };

  const handleConfirmMakePublic = async () => {
    if (!profileData?.hasValidHandle || isTogglingPublic) return;
    setIsTogglingPublic(true);
    setPublicToggleFeedback(null);
    try {
      const res = await setProfileVisibility(true);
      if (!res.success) {
        setPublicToggleFeedback({ type: "error", message: res.error });
        return;
      }
      setProfileData(res.data);
      setShowPublicConfirm(false);
      setPublicToggleFeedback({
        type: "success",
        message: "Your public profile is now live.",
      });
      router.refresh();
    } catch (err: unknown) {
      setPublicToggleFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to make profile public.",
      });
    } finally {
      setIsTogglingPublic(false);
    }
  };

  const handleProjectPrivacySaved = (
    projectId: string,
    updated: ProjectPrivacyUpdatePayload
  ) => {
    setPrivacyItems((prev) =>
      prev.map((item) =>
        item.projectId === projectId
          ? {
              ...item,
              ...updated,
              effectiveVisibility: updated.visibility,
            }
          : item
      )
    );
  };

  const displayName =
    profileData?.name || profileData?.username || session?.user?.name || "No name provided";
  const displayAvatar = profileData?.avatarUrl || session?.user?.image || null;
  const publicProfilePath = profileData?.username ? `/${profileData.username}` : "";
  const fullPublicUrl = origin && publicProfilePath ? `${origin}${publicProfilePath}` : publicProfilePath;

  return (
    <div className="flex flex-col flex-1 p-4 sm:p-8 bg-zinc-50 dark:bg-black w-full min-h-screen font-sans">
      <div className="max-w-3xl w-full mx-auto flex flex-col gap-8">
        {/* Page Header */}
        <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/workspaces"
              className="flex items-center gap-2 pr-3 border-r border-zinc-200 dark:border-zinc-800 group hover:opacity-85 transition-opacity shrink-0"
            >
              <Image
                src="/logo.png"
                alt="Pillar Logo"
                width={24}
                height={24}
                className="w-6 h-6 object-contain dark:invert"
              />
              <span className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Pillar
              </span>
            </Link>
            <div className="flex flex-col gap-0.5 min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
                Profile &amp; Privacy
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Manage your account details, public handle, and project showcase visibility.
              </p>
            </div>
          </div>
          <Link
            href="/workspaces"
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 shrink-0"
          >
            &larr; Back to Workspaces
          </Link>
        </div>

        {loadError && (
          <div
            role="alert"
            className="p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-400 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Section 1: Account */}
        <section
          aria-labelledby="account-section-heading"
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="account-section-heading"
                className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Account
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Your display name and avatar shown across workspaces and public profiles.
              </p>
            </div>
            {!isEditingAccount && (
              <button
                type="button"
                onClick={() => {
                  setAccountFeedback(null);
                  setIsEditingAccount(true);
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-black dark:text-black dark:bg-white rounded-md hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors shrink-0"
              >
                Edit Profile
              </button>
            )}
          </div>

          {!isEditingAccount ? (
            <div className="space-y-5">
              <div className="flex items-center gap-4 sm:gap-5 min-w-0">
                {displayAvatar ? (
                  <img
                    src={displayAvatar}
                    alt={`${displayName} avatar`}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-2xl font-semibold text-zinc-500 shrink-0">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <p className="text-lg sm:text-xl font-semibold text-black dark:text-white truncate">
                    {displayName}
                  </p>
                  <p className="text-sm text-zinc-500 truncate">
                    {profileData?.email || session?.user?.email || "No email provided"}
                  </p>
                  {profileData?.githubUsername && (
                    <p className="text-xs text-zinc-500 flex items-center gap-1.5">
                      <svg
                        className="w-3.5 h-3.5 shrink-0"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          fillRule="evenodd"
                          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                          clipRule="evenodd"
                        />
                      </svg>
                      <span className="truncate">github.com/{profileData.githubUsername}</span>
                    </p>
                  )}
                </div>
              </div>

              {profileData && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="flex flex-col gap-1 p-3 bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-lg">
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                      Joined
                    </span>
                    <span className="text-sm sm:text-base font-medium text-black dark:text-white">
                      {new Date(profileData.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 p-3 bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-lg">
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                      Workspaces
                    </span>
                    <span className="text-sm sm:text-base font-medium text-black dark:text-white">
                      {profileData._count?.workspaceMembers || 0}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 p-3 bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-lg">
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                      Tasks
                    </span>
                    <span className="text-sm sm:text-base font-medium text-black dark:text-white">
                      {profileData._count?.issuesAssigned || 0} Assigned
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 p-3 bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-lg">
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                      Comments
                    </span>
                    <span className="text-sm sm:text-base font-medium text-black dark:text-white">
                      {profileData._count?.comments || 0} Written
                    </span>
                  </div>
                </div>
              )}

              {accountFeedback && (
                <div
                  role="status"
                  className={`p-3 rounded-md text-xs font-medium flex items-center gap-2 ${
                    accountFeedback.type === "success"
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
                      : "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
                  }`}
                >
                  {accountFeedback.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{accountFeedback.message}</span>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveAccount} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="account-name-input"
                  className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Name
                </label>
                <input
                  id="account-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white text-sm text-black dark:text-white"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="account-avatar-input"
                  className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Avatar URL
                </label>
                <input
                  id="account-avatar-input"
                  type="url"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.jpg"
                  className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white text-sm text-black dark:text-white"
                />
              </div>

              {accountFeedback && (
                <div
                  role="status"
                  className={`p-3 rounded-md text-xs font-medium flex items-center gap-2 ${
                    accountFeedback.type === "success"
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
                      : "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{accountFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingAccount(false);
                    setAccountFeedback(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-zinc-600 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingAccount}
                  className="px-5 py-2 text-xs font-medium text-white bg-black dark:text-black dark:bg-white rounded-md hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-50"
                >
                  {isSavingAccount ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Section 2: Public Handle & Public Profile Toggle */}
        <section
          aria-labelledby="public-handle-heading"
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 sm:p-6 space-y-6"
        >
          <div className="flex items-start gap-2.5">
            <Globe className="w-5 h-5 text-zinc-600 dark:text-zinc-300 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h2
                id="public-handle-heading"
                className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Public handle &amp; visibility
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Claim your unique URL and decide whether your profile is discoverable publicly.
              </p>
            </div>
          </div>

          {isLoadingInitial ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-10 rounded-md bg-zinc-100 dark:bg-zinc-900" />
              <div className="h-12 rounded-md bg-zinc-100 dark:bg-zinc-900" />
            </div>
          ) : (
            <>
              {/* Public Handle */}
              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 block">
                  Public handle
                </span>

                {profileData?.hasValidHandle ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                      <code className="text-sm font-mono text-zinc-900 dark:text-zinc-100 break-all">
                        {fullPublicUrl}
                      </code>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        {profileData.handleChangesRemaining ?? 0} of 2 renames left (30d)
                      </span>
                    </div>

                    <form onSubmit={handleRequestRename} className="space-y-2.5">
                      <label
                        htmlFor="rename-handle-input"
                        className="text-xs text-zinc-600 dark:text-zinc-400 block"
                      >
                        Change handle (3–30 lowercase letters, digits, hyphens, or underscores).
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="flex items-center flex-1 min-w-0 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 focus-within:ring-2 focus-within:ring-black dark:focus-within:ring-white overflow-hidden">
                          <span className="px-3 py-2 text-xs sm:text-sm font-mono text-zinc-500 bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 shrink-0 max-w-[45%] truncate">
                            {origin ? `${origin}/` : "/"}
                          </span>
                          <input
                            id="rename-handle-input"
                            type="text"
                            value={renameInput}
                            onChange={(e) => {
                              setRenameInput(e.target.value);
                              setHandleError(null);
                              setHandleSuccess(null);
                              setShowRenameConfirm(false);
                            }}
                            placeholder="new-handle"
                            autoComplete="off"
                            spellCheck={false}
                            aria-describedby="rename-handle-hint"
                            className="w-full min-w-0 px-3 py-2 text-sm font-mono bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={!renameInput.trim() || isRenamingHandle}
                          className="px-4 py-2 text-xs font-medium rounded-md text-white bg-black dark:text-black dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-40 shrink-0"
                        >
                          Change handle
                        </button>
                      </div>

                      <p
                        id="rename-handle-hint"
                        className={`text-xs ${
                          renameInput.length > 0 && !renameFormatCheck.valid
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-zinc-500 dark:text-zinc-400"
                        }`}
                      >
                        {renameInput.length > 0 && !renameFormatCheck.valid
                          ? renameFormatCheck.error
                          : renameInput.trim()
                          ? `New URL: ${origin ? `${origin}/` : "/"}${renameFormatCheck.normalized}`
                          : "You can switch back to any of your previously owned handles later."}
                      </p>
                    </form>

                    {showRenameConfirm && (
                      <div
                        role="region"
                        aria-label="Confirm handle rename"
                        className="rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3.5 space-y-3"
                      >
                        <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-200">
                          Your old link keeps redirecting to your new one. You&apos;ll keep the old
                          handle reserved, and you can switch back to it.
                        </p>
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => setShowRenameConfirm(false)}
                            disabled={isRenamingHandle}
                            className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmRename}
                            disabled={isRenamingHandle}
                            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {isRenamingHandle ? "Renaming..." : "Confirm rename"}
                          </button>
                        </div>
                      </div>
                    )}

                    {(profileData.previousHandles?.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                          Previous handles (redirecting to /{profileData.username})
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {profileData.previousHandles.map((prevHandle) => (
                            <button
                              key={prevHandle}
                              type="button"
                              onClick={() => {
                                setRenameInput(prevHandle);
                                setHandleError(null);
                                setHandleSuccess(null);
                                setShowRenameConfirm(false);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
                              title={`Switch back to /${prevHandle}`}
                            >
                              <span>/{prevHandle}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleClaimSubmit} className="space-y-2.5">
                    <label
                      htmlFor="claim-handle-input"
                      className="text-xs text-zinc-600 dark:text-zinc-400 block"
                    >
                      Choose a permanent handle (3–30 lowercase letters, digits, hyphens, or underscores).
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="flex items-center flex-1 min-w-0 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 focus-within:ring-2 focus-within:ring-black dark:focus-within:ring-white overflow-hidden">
                        <span className="px-3 py-2 text-xs sm:text-sm font-mono text-zinc-500 bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 shrink-0 max-w-[45%] truncate">
                          {origin ? `${origin}/` : "/"}
                        </span>
                        <input
                          id="claim-handle-input"
                          type="text"
                          value={handleInput}
                          onChange={(e) => {
                            setHandleInput(e.target.value);
                            setHandleError(null);
                            setHandleSuccess(null);
                          }}
                          placeholder="your-handle"
                          autoComplete="off"
                          spellCheck={false}
                          aria-describedby="claim-handle-hint"
                          className="w-full min-w-0 px-3 py-2 text-sm font-mono bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!handleInput.trim() || isClaimingHandle}
                        className="px-4 py-2 text-xs font-medium rounded-md text-white bg-black dark:text-black dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-40 shrink-0"
                      >
                        {isClaimingHandle ? "Claiming..." : "Claim handle"}
                      </button>
                    </div>

                    <p
                      id="claim-handle-hint"
                      className={`text-xs ${
                        handleInput.length > 0 && !handleFormatCheck.valid
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      {handleInput.length > 0 && !handleFormatCheck.valid
                        ? handleFormatCheck.error
                        : handleInput.trim()
                        ? `Preview: ${origin ? `${origin}/` : "/"}${handleFormatCheck.normalized}`
                        : "Your current username does not qualify as a public handle yet."}
                    </p>
                  </form>
                )}

                {handleError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{handleError}</span>
                  </p>
                )}
                {handleSuccess && (
                  <p role="status" className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{handleSuccess}</span>
                  </p>
                )}
              </div>

              {/* Public profile toggle */}
              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <span
                      id="public-profile-toggle-label"
                      className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block"
                    >
                      Public profile
                    </span>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {profileData?.hasValidHandle
                        ? "When enabled, anyone with your URL can view projects you explicitly set to Anonymized or Public."
                        : "Claim a valid public handle first to enable your public profile."}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={profileData?.isProfilePublic ?? false}
                    aria-labelledby="public-profile-toggle-label"
                    disabled={!profileData?.hasValidHandle || isTogglingPublic}
                    onClick={handleTogglePublicClick}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-40 disabled:cursor-not-allowed ${
                      profileData?.isProfilePublic
                        ? "bg-emerald-600 dark:bg-emerald-500"
                        : "bg-zinc-300 dark:bg-zinc-700"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        profileData?.isProfilePublic ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {/* Inline confirmation panel when turning ON */}
                {showPublicConfirm && !profileData?.isProfilePublic && (
                  <div
                    role="region"
                    aria-label="Confirm making public profile visible"
                    className="rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3.5 space-y-3"
                  >
                    <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-200">
                      Making your profile public exposes{" "}
                      <span className="font-mono font-semibold">{fullPublicUrl}</span> to anyone on
                      the internet. Only projects you opt in below will be shown.
                    </p>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setShowPublicConfirm(false)}
                        disabled={isTogglingPublic}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmMakePublic}
                        disabled={isTogglingPublic}
                        className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {isTogglingPublic ? "Enabling..." : "Confirm"}
                      </button>
                    </div>
                  </div>
                )}

                {profileData?.isProfilePublic && profileData?.hasValidHandle && (
                  <div>
                    <Link
                      href={publicProfilePath}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <span>View public profile</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                )}

                {publicToggleFeedback && (
                  <p
                    role="status"
                    className={`text-xs font-medium flex items-center gap-1.5 ${
                      publicToggleFeedback.type === "success"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {publicToggleFeedback.type === "success" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{publicToggleFeedback.message}</span>
                  </p>
                )}
              </div>
            </>
          )}
        </section>

        {/* Section 3: Project Visibility */}
        <section aria-labelledby="project-visibility-heading" className="space-y-4 pb-8">
          <div>
            <h2
              id="project-visibility-heading"
              className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Project visibility
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              All projects start Private. Choose what each workspace project may contribute to your public profile.
            </p>
          </div>

          {isLoadingInitial ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-44 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800" />
            </div>
          ) : privacyItems.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 text-sm text-zinc-500 dark:text-zinc-400">
              You are not a member of any projects yet.
            </div>
          ) : (
            <div className="space-y-4">
              {privacyItems.map((item) => (
                <ProfilePrivacyCard
                  key={item.projectId}
                  item={item}
                  onSaved={handleProjectPrivacySaved}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ClientProfileSettings(props: ClientProfileSettingsProps) {
  return (
    <SessionProvider>
      <ProfileSettingsForm {...props} />
    </SessionProvider>
  );
}
