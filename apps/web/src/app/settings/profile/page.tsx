import { cookies } from "next/headers";
import ClientProfileSettings from "./ClientProfileSettings";
import { getMe, getPrivacy } from "../../../actions/profileActions";

export default async function ProfileSettingsPage() {
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get("next-auth.session-token")?.value ||
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  const [meRes, privacyRes] = sessionToken
    ? await Promise.all([getMe(), getPrivacy()])
    : [null, null];

  const initialLoadError =
    meRes && !meRes.success
      ? meRes.error
      : privacyRes && !privacyRes.success
      ? privacyRes.error
      : null;

  return (
    <ClientProfileSettings
      sessionToken={sessionToken}
      initialProfile={meRes?.success ? meRes.data : null}
      initialPrivacy={privacyRes?.success && Array.isArray(privacyRes.data) ? privacyRes.data : []}
      initialLoadError={initialLoadError}
    />
  );
}
