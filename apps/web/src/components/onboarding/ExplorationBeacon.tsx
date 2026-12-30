"use client";

import { useEffect, useRef } from "react";
import { recordExplorationView, type OnboardingEntityType } from "../../actions/onboardingActions";

interface ExplorationBeaconProps {
  projectId: string;
  entityType: OnboardingEntityType;
  entityId: string;
}

const VISIBLE_THRESHOLD_MS = 3_000;

/**
 * Visibility-gated exploration beacon.
 * Fires once per mount per entity after the tab has been continuously visible for >= 3 seconds.
 * Never fires on SSR, hidden tabs, or prefetch. Renders null and swallows all errors.
 */
export default function ExplorationBeacon({
  projectId,
  entityType,
  entityId,
}: ExplorationBeaconProps) {
  const firedKeyRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const key = `${projectId}:${entityType}:${entityId}`;
    if (firedKeyRef.current === key) return;

    const clearPending = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const scheduleIfVisible = () => {
      if (firedKeyRef.current === key) return;
      if (document.visibilityState !== "visible") {
        clearPending();
        return;
      }
      clearPending();
      timerRef.current = setTimeout(() => {
        if (document.visibilityState !== "visible" || firedKeyRef.current === key) {
          return;
        }
        firedKeyRef.current = key;
        void recordExplorationView(projectId, entityType, entityId).catch(() => {});
      }, VISIBLE_THRESHOLD_MS);
    };

    scheduleIfVisible();
    document.addEventListener("visibilitychange", scheduleIfVisible);

    return () => {
      clearPending();
      document.removeEventListener("visibilitychange", scheduleIfVisible);
    };
  }, [projectId, entityType, entityId]);

  return null;
}
