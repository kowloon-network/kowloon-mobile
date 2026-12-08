// Moderation reports (Flags) as a tappable list -- used on the admin home
// (open reports) and the Moderation screen. Each row opens the report screen
// (app/admin/report/[id].js). Mirrors the web's components/admin/reports.jsx.
//
// The server enriches each flag with targetSummary {title, excerpt, removed},
// targetActor {id, name} and reporter {id, name}.

import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";

import { Trans, useTranslation } from "react-i18next";

import { useInk } from "../../lib/useInk.js";
import { t } from "../../lib/i18n.js";
import { Mirror } from "../../lib/direction.js";

const KNOWN_TYPES = new Set(["Reply", "Post", "Page", "Bookmark", "Group", "Circle", "User"]);

// What the reported thing is called ("Post", "Account"); unknown types show
// as they come from the server.
export function typeLabel(type) {
  if (KNOWN_TYPES.has(type)) return t(`admin.reports.types.${type}`);
  return type || t("admin.reports.item");
}

// The same in lower case, for use mid-sentence ("Remove this post?").
export function typeLower(type) {
  if (KNOWN_TYPES.has(type)) return t(`admin.reports.typesLower.${type}`);
  return type ? type.toLowerCase() : t("admin.reports.typesLower.Item");
}

export function reasonLabel(reason, fallback) {
  if (!reason) return fallback ?? t("admin.reports.fallback");
  if (typeof reason === "string") return reason;
  return reason.label || reason.description || reason.code || (fallback ?? t("admin.reports.fallback"));
}

export function fmtDate(d) {
  if (!d) return "";
  return new Date(d).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function targetLabel(flag) {
  // `summary`, not `t` -- shadowing the i18n `t` made the gone-item label throw.
  const summary = flag?.targetSummary;
  if (summary?.title) return summary.title;
  if (summary?.excerpt) return summary.excerpt;
  if (summary && summary.exists === false) return t("admin.reports.itemGone");
  return flag?.target || "--";
}

export function personName(person, fallbackId) {
  return person?.name || person?.id || fallbackId || "--";
}

export function StatusChip({ status }) {
  const { t } = useTranslation();
  const tone =
    status === "open"
      ? "bg-warning/15 text-warning"
      : status === "resolved"
      ? "bg-success/15 text-success"
      : "bg-base-200 text-base-content/50";
  return (
    <Text className={`font-ui uppercase tracking-[0.14em] text-[10px] px-2 py-0.5 ${tone}`}>
      {["open", "resolved", "dismissed"].includes(status) ? t(`admin.reports.status.${status}`) : status}
    </Text>
  );
}

export function ReportsList({ flags, empty, showReason = false, showStatus = false }) {
  const { t } = useTranslation();
  const router = useRouter();
  const ink = useInk();

  if (!flags?.length) {
    return (
      <View className="border-y border-base-200 py-5 items-center">
        <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/45">
          {empty ?? t("admin.dash.noOpenReports")}
        </Text>
      </View>
    );
  }

  return (
    <View className="border-t border-base-200">
      {flags.map((flag) => {
        const removed = !!flag.targetSummary?.removed;
        const type = typeLabel(flag.targetType);
        return (
          <Pressable
            key={flag.id}
            onPress={() => router.push(`/admin/report/${encodeURIComponent(flag.id)}`)}
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            className="flex-row items-center py-3 border-b border-base-200"
            accessibilityRole="button"
          >
            <View className="flex-1 min-w-0 me-2">
              <Text
                numberOfLines={1}
                className={`font-reading text-base ${removed ? "line-through text-base-content/50" : "text-base-content"}`}
              >
                {targetLabel(flag)}
              </Text>
              <View className="flex-row flex-wrap items-center mt-0.5" style={{ gap: 6 }}>
                <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/45">
                  {showReason
                    ? t("admin.reports.typeWithReason", { type, reason: reasonLabel(flag.reason) })
                    : type}
                </Text>
                <Text className="font-ui text-[11px] text-base-content/45">{fmtDate(flag.createdAt)}</Text>
                {showStatus ? <StatusChip status={flag.status} /> : null}
              </View>
              <Text numberOfLines={1} className="font-ui text-xs text-base-content/65 mt-1">
                <Trans
                  i18nKey="admin.reports.byLine"
                  values={{
                    author: personName(flag.targetActor, flag.targetActorId),
                    reporter: personName(flag.reporter, flag.actorId),
                  }}
                  components={{ muted: <Text className="text-base-content/45" /> }}
                />
              </Text>
            </View>
            <Mirror><ChevronRight size={18} color={ink(0.35)} strokeWidth={1.75} /></Mirror>
          </Pressable>
        );
      })}
    </View>
  );
}
