import { getSession, listSessions, requirePageSession } from "@/lib/auth";
import { SettingsView } from "@/components/settings/SettingsView";

export const dynamic = "force-dynamic";

function describeAgent(ua: string | null) {
  if (!ua) return "Unknown device";
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad/i.test(ua)
      ? "iOS"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "Mac"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Unknown OS";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  return `${browser} on ${os}`;
}

export default async function SettingsPage() {
  await requirePageSession();
  const current = await getSession();
  const sessions = (await listSessions()).reverse().map((s) => ({
    id: s.id,
    device: describeAgent(s.userAgent),
    remember: s.remember,
    lastSeen: s.lastSeenAt.toISOString(),
    current: s.id === current?.id,
  }));
  return <SettingsView sessions={sessions} />;
}
