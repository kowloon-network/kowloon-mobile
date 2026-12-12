// One moderation report: what was reported, by whom, why, and the four
// things an admin can do about it (blocking a local author is a ban). Mirrors the web's AdminReportPage.

import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EyeOff, Trash2, UserX, Flame, ExternalLink, TriangleAlert } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { usePullRefresh } from "../../../src/lib/usePullRefresh.js";
import { useInk } from "../../../src/lib/useInk.js";
import {
  StatusChip,
  fmtDate,
  personName,
  reasonLabel,
  typeLabel as typeLabelOf,
  typeLower as typeLowerOf,
} from "../../../src/components/admin/ReportsList.jsx";
import { banMessage, domainOf, ownDomain } from "../../../src/components/admin/blocklistUtils.js";
import { useStaffRole } from "../../../src/lib/useIsAdmin.js";
import { ContentWarningSheet } from "../../../src/components/posts/ContentWarning.jsx";

// Where the reported thing can be opened in the app.
const VIEW_ROUTE = {
  Post: (id) => `/post/${encodeURIComponent(id)}`,
  Group: (id) => `/group/${encodeURIComponent(id)}`,
  Circle: (id) => `/circle/${encodeURIComponent(id)}`,
  User: (id) => `/user/${encodeURIComponent(id)}`,
};

const DANGER = "#CC272E";

function Field({ label, children }) {
  return (
    <View className="py-3 border-b border-base-200" accessible={false}>
      <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/50 mb-1">
        {label}
      </Text>
      {children}
    </View>
  );
}

function Person({ person, id }) {
  const { t } = useTranslation();
  const router = useRouter();
  const pid = person?.id || id;
  if (!pid) return <Text className="font-ui text-sm text-base-content/40">--</Text>;
  return (
    <Pressable
      onPress={() => router.push(`/user/${encodeURIComponent(pid)}`)}
      accessibilityRole="link"
      accessibilityHint={t("admin.report.openProfile", { name: personName(person, id) })}
    >
      <Text className="font-ui text-sm font-bold text-base-content">{personName(person, id)}</Text>
      {person?.name ? (
        <Text numberOfLines={1} className="font-ui text-xs text-base-content/50">
          {pid}
        </Text>
      ) : null}
    </Pressable>
  );
}

function ActionButton({ icon, label, hint, onPress, disabled, danger }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      className={`flex-row items-start px-4 py-3 mb-2 border-2 ${
        danger ? "border-error/40" : "border-base-300"
      } ${disabled ? "opacity-40" : ""}`}
    >
      <View className="mt-0.5 me-3">{icon}</View>
      <View className="flex-1 min-w-0">
        <Text
          className={`font-ui uppercase tracking-[0.14em] text-[11px] ${
            danger ? "text-error" : "text-base-content"
          }`}
        >
          {label}
        </Text>
        <Text className="font-ui text-xs text-base-content/55 mt-0.5">{hint}</Text>
      </View>
    </Pressable>
  );
}

export default function AdminReport() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const client = useActiveClient();
  const isMod = useStaffRole() === "mod";
  const ink = useInk();

  const [flag, setFlag] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [cwOpen, setCwOpen] = useState(false);

  const load = useCallback(async () => {
    if (!client || !id) return;
    try {
      const res = await client.admin.getFlag({ flagId: String(id) });
      setFlag(res?.flag || null);
      setError(res?.flag ? null : t("admin.report.notFound"));
    } catch (e) {
      setError(
        e?.status === 404 || e?.statusCode === 404
          ? t("admin.report.notFound")
          : e?.message || t("admin.report.couldntLoad")
      );
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useEffect(() => {
    load();
  }, [load]);
  // load() never shows the full-screen spinner after the first time.
  const { refreshing, onRefresh } = usePullRefresh(load);

  async function run(action, doneText) {
    setBusy(true);
    try {
      await action();
      setDone(doneText);
      await load();
    } catch (e) {
      Alert.alert(t("admin.didntWork"), e?.message || t("admin.pleaseTryAgain"));
    } finally {
      setBusy(false);
    }
  }

  function confirmThen(title, message, buttonText, action, doneText) {
    Alert.alert(title, message, [
      { text: t("common.cancel"), style: "cancel" },
      { text: buttonText, style: "destructive", onPress: () => run(action, doneText) },
    ]);
  }

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
        <AppHeader back title={t("admin.report.title")} />
        <View className="py-20 items-center">
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  if (!flag) {
    return (
      <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
        <AppHeader back title={t("admin.report.title")} />
        <Text className="font-ui text-base text-base-content/70 px-5 py-10">{error}</Text>
      </SafeAreaView>
    );
  }

  const ts = flag.targetSummary || {};
  const typeLabel = typeLabelOf(flag.targetType);
  const typeLower = typeLowerOf(flag.targetType);
  const isOpen = flag.status === "open";
  const authorName = personName(flag.targetActor, flag.targetActorId);
  const authorId = flag.targetActor?.id || flag.targetActorId;
  const authorIsLocal = !!authorId && domainOf(authorId) === ownDomain(client);
  const viewRoute = ts.exists !== false ? VIEW_ROUTE[flag.targetType]?.(flag.target) : null;
  const images = [
    ...(ts.image ? [ts.image] : []),
    ...(ts.attachments || []).filter((a) => a?.mediaType?.startsWith("image/")).map((a) => a.url),
  ].slice(0, 4);

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("admin.report.title")} />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View className="flex-row items-center mb-2" style={{ gap: 8 }}>
          <StatusChip status={flag.status} />
          <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/50">
            {t("admin.report.typeReported", { type: typeLabel, date: fmtDate(flag.createdAt) })}
          </Text>
        </View>
        <Text className="font-reading text-3xl text-base-content mb-5" accessibilityRole="header">
          {reasonLabel(flag.reason)}
        </Text>

        {done ? (
          <Text className="font-ui text-sm text-success border-s-4 border-success ps-3 mb-4">{done}</Text>
        ) : null}

        {/* The reported thing */}
        <View className="border-2 border-base-300 p-4 mb-5">
          <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/50 mb-2">
            {ts.removed ? t("admin.report.whatReportedRemoved") : t("admin.report.whatReported")}
          </Text>
          {ts.exists === false ? (
            <Text className="font-ui text-sm text-base-content/50">
              {t("admin.report.noLongerExists", { type: typeLower })}
            </Text>
          ) : (
            <>
              {ts.title ? (
                <Text
                  className={`font-reading text-xl mb-1 ${
                    ts.removed ? "line-through text-base-content/50" : "text-base-content"
                  }`}
                >
                  {ts.title}
                </Text>
              ) : null}
              {ts.excerpt && ts.excerpt !== ts.title ? (
                <Text className="font-ui text-base text-base-content/80 leading-6">{ts.excerpt}</Text>
              ) : null}
              {images.length ? (
                <View className="flex-row flex-wrap mt-3" style={{ gap: 4 }}>
                  {images.map((uri) => (
                    <Image
                      key={uri}
                      source={{ uri }}
                      resizeMode="cover"
                      className="bg-base-200"
                      accessible={false}
                      style={{ width: images.length === 1 ? "100%" : "49%", aspectRatio: 1 }}
                    />
                  ))}
                </View>
              ) : null}
            </>
          )}
          {viewRoute ? (
            <Pressable
              onPress={() => router.push(viewRoute)}
              className="flex-row items-center mt-3"
              accessibilityRole="link"
            >
              <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-primary me-1.5">
                {t("admin.report.seeInContext")}
              </Text>
              <ExternalLink size={12} color={ink(0.6)} strokeWidth={1.75} />
            </Pressable>
          ) : null}
        </View>

        <View className="mb-6">
          <Field label={t("admin.report.postedBy")}>
            <Person person={flag.targetActor} id={flag.targetActorId} />
          </Field>
          <Field label={t("admin.report.reportedBy")}>
            <Person person={flag.reporter} id={flag.actorId} />
          </Field>
          {flag.notes ? (
            <Field label={t("admin.report.reportersNote")}>
              <Text className="font-ui text-base text-base-content leading-6">{flag.notes}</Text>
            </Field>
          ) : null}
          {!isOpen ? (
            <Field label={flag.status === "dismissed" ? t("admin.report.dismissed") : t("admin.report.resolved")}>
              <Text className="font-ui text-sm text-base-content">
                {flag.resolver
                  ? t("admin.report.resolvedBy", {
                      date: fmtDate(flag.resolvedAt),
                      name: personName(flag.resolver, flag.resolvedBy),
                    })
                  : fmtDate(flag.resolvedAt)}
              </Text>
            </Field>
          ) : null}
        </View>

        {isOpen ? (
          <View>
            <Text
              className="font-reading text-2xl text-base-content border-b-2 border-base-300 pb-2 mb-3"
              accessibilityRole="header"
            >
              {t("admin.report.whatToDo")}
            </Text>
            <ActionButton
              icon={<EyeOff size={16} color={ink(0.6)} strokeWidth={1.75} />}
              label={t("admin.report.ignore")}
              hint={t("admin.report.ignoreHint")}
              disabled={busy}
              onPress={() =>
                run(
                  () => client.admin.ignoreFlag({ flagId: flag.id }),
                  t("admin.report.dismissedDone")
                )
              }
            />
            {flag.targetType === "Post" || flag.targetType === "Reply" ? (
              <ActionButton
                icon={<TriangleAlert size={16} color={ink(0.6)} strokeWidth={1.75} />}
                label={t("admin.report.addCw")}
                hint={t("admin.report.addCwHintApp")}
                disabled={busy || ts.exists === false || ts.removed}
                onPress={() => setCwOpen(true)}
              />
            ) : null}
            <ActionButton
              icon={<Trash2 size={16} color={ink(0.6)} strokeWidth={1.75} />}
              label={t("admin.report.remove")}
              hint={t("admin.report.removeHint")}
              disabled={busy || ts.exists === false}
              onPress={() =>
                confirmThen(
                  t("admin.report.removeTitle", { type: typeLower }),
                  t("admin.report.willBeNotified", { name: authorName }),
                  t("admin.report.remove"),
                  () => client.admin.removeFlaggedItem({ flagId: flag.id }),
                  t("admin.report.removedDone")
                )
              }
            />
            {authorIsLocal && isMod ? (
              <Text className="font-ui text-xs text-base-content/55 py-3">
                {t("admin.report.modBanNote", { type: typeLower })}
              </Text>
            ) : authorIsLocal ? (
              <ActionButton
                danger
                icon={<UserX size={16} color={DANGER} strokeWidth={1.75} />}
                label={t("admin.report.banAuthor")}
                hint={t("admin.report.banAuthorHint")}
                disabled={busy || !authorId}
                onPress={() =>
                  confirmThen(
                    t("admin.ban.title", { name: authorName }),
                    banMessage(authorName),
                    t("admin.ban"),
                    () => client.admin.blockFlaggedAuthor({ flagId: flag.id, confirmBan: true }),
                    t("admin.report.bannedDoneApp", { name: authorName })
                  )
                }
              />
            ) : (
              <ActionButton
                danger
                icon={<UserX size={16} color={DANGER} strokeWidth={1.75} />}
                label={t("admin.report.blockCreator")}
                hint={t("admin.report.blockCreatorHint")}
                disabled={busy || !authorId}
                onPress={() =>
                  confirmThen(
                    t("admin.report.blockTitle", { name: authorName }),
                    t("admin.report.blockMsgApp"),
                    t("admin.report.block"),
                    () => client.admin.blockFlaggedAuthor({ flagId: flag.id }),
                    t("admin.report.blockedDone", { name: authorName })
                  )
                }
              />
            )}
            <ActionButton
              danger
              icon={<Flame size={16} color={DANGER} strokeWidth={1.75} />}
              label={t("admin.report.deletePermanently")}
              hint={t("admin.report.deleteHint")}
              disabled={busy || ts.exists === false}
              onPress={() =>
                confirmThen(
                  t("admin.report.deleteTitle", { type: typeLower }),
                  t("admin.report.cantUndo"),
                  t("common.delete"),
                  () => client.admin.hardDeleteFlaggedItem({ flagId: flag.id }),
                  t("admin.report.deletedDone")
                )
              }
            />
            {busy ? <ActivityIndicator className="mt-2" /> : null}
          </View>
        ) : null}
      </ScrollView>
      {cwOpen ? (
        <ContentWarningSheet
          visible
          title={t("admin.report.cwSheetTitle")}
          doneLabel={t("admin.report.addWarning")}
          value={null}
          sensitive={false}
          showSensitive={images.length > 0 || (ts.attachments || []).length > 0}
          busy={busy}
          onClose={() => setCwOpen(false)}
          onDone={(cw, sensitive) => {
            if (!cw && !sensitive) {
              Alert.alert(t("admin.report.nothingToAdd"), t("admin.report.nothingToAddMsg"));
              return;
            }
            setCwOpen(false);
            run(
              () => client.admin.warnFlaggedItem({ flagId: flag.id, contentWarning: cw, sensitive }),
              t("admin.report.cwDone")
            );
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
