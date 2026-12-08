// One server block list -- Blocked (people and servers) or Defederated
// (servers only). Add form, the member list with inline reason editing and
// Remove, and (Blocked only) the Private / Public switch. Used by the
// Moderation screen.

import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { useActiveClient } from "../../lib/useActiveClient.js";
import { useInk } from "../../lib/useInk.js";
import { fmtDate } from "./ReportsList.jsx";
import { banMessage, domainOf, isConflict, ownDomain, parseTarget } from "./blocklistUtils.js";
import { useStaffRole } from "../../lib/useIsAdmin.js";

export const inputCls =
  "bg-field border border-base-300 px-3 py-2.5 font-ui text-base text-base-content";

// Phrasebook keys per list (admin.blocklist.*).
const COPY = {
  blocked: {
    explain: "admin.blocklist.blocked.explainApp",
    placeholder: "admin.blocklist.blocked.placeholder",
    empty: "admin.blocklist.blocked.emptyApp",
  },
  defederated: {
    explain: "admin.blocklist.defederated.explainApp",
    placeholder: null, // "example.org"
    empty: "admin.blocklist.defederated.empty",
  },
};

export function Label({ children }) {
  return (
    <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mb-1.5">
      {children}
    </Text>
  );
}

export function SmallButton({ label, onPress, disabled, danger, primary, accessibilityLabel }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      android_ripple={{ color: "rgba(0,0,0,0.08)" }}
      className={`px-3 py-2 ${primary ? "bg-primary" : danger ? "" : "bg-base-200"} ${
        disabled ? "opacity-40" : ""
      }`}
    >
      <Text
        className={`font-ui uppercase tracking-[0.12em] text-[10px] ${
          primary ? "text-primary-content" : danger ? "text-error" : "text-base-content"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Chip({ label, danger }) {
  return (
    <Text
      className={`font-ui uppercase tracking-[0.14em] text-[10px] px-2 py-0.5 ${
        danger ? "text-error bg-error/10" : "text-base-content/50 bg-base-200"
      }`}
    >
      {label}
    </Text>
  );
}

function MemberRow({ member, list, domain, editing, onEdit, onCancel, onSave, onRemove, canRemove = true }) {
  const { t } = useTranslation();
  const ink = useInk();
  const [draft, setDraft] = useState(member.summary || "");
  const [saving, setSaving] = useState(false);
  const banned = list === "blocked" && member.type === "Person" && domainOf(member.id) === domain;

  useEffect(() => {
    if (editing) setDraft(member.summary || "");
  }, [editing, member.summary]);

  async function save() {
    setSaving(true);
    try {
      await onSave(member, draft.trim());
    } finally {
      setSaving(false);
    }
  }

  return (
    <View className="border-b border-base-200">
      <Pressable
        onPress={() => (editing ? onCancel() : onEdit(member))}
        android_ripple={{ color: "rgba(0,0,0,0.05)" }}
        className="py-3"
        accessibilityRole="button"
        accessibilityState={{ expanded: !!editing }}
        accessibilityHint={t("admin.blocklist.editEntry", { name: member.name || member.id })}
      >
        <Text numberOfLines={1} className="font-ui text-sm font-bold text-base-content">
          {member.name || member.id}
        </Text>
        <Text numberOfLines={1} className="font-ui text-xs text-base-content/55">
          {member.id}
        </Text>
        <View className="flex-row flex-wrap items-center mt-1" style={{ gap: 6 }}>
          {banned ? (
            <Chip label={t("admin.banned")} danger />
          ) : (
            <Chip label={member.type === "Server" ? t("admin.server") : t("admin.person")} />
          )}
          {member.createdAt ? (
            <Text className="font-ui text-[11px] text-base-content/45">{fmtDate(member.createdAt)}</Text>
          ) : null}
        </View>
        {!editing ? (
          <Text
            className={`font-ui text-xs mt-1 ${member.summary ? "text-base-content/70" : "text-base-content/40"}`}
          >
            {member.summary || t("admin.blocklist.noReasonTap")}
          </Text>
        ) : null}
      </Pressable>

      {editing ? (
        <View className="pb-3">
          <Label>{t("admin.reason")}</Label>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            accessibilityLabel={t("admin.reason")}
            placeholder={t("admin.blocklist.reasonPlaceholderEditApp")}
            placeholderTextColor={ink(0.35)}
            multiline
            className={inputCls}
          />
          <View className="flex-row items-center mt-2" style={{ gap: 8 }}>
            <SmallButton
              primary
              label={saving ? t("admin.blocklist.savingShort") : t("common.save")}
              onPress={save}
              disabled={saving}
            />
            <SmallButton label={t("common.cancel")} onPress={onCancel} disabled={saving} />
            <View className="flex-1" />
            {canRemove ? (
              <SmallButton danger label={t("common.remove")} onPress={() => onRemove(member)} disabled={saving} />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function BlocklistView({ list }) {
  const { t } = useTranslation();
  const client = useActiveClient();
  const ink = useInk();
  const copy = COPY[list];
  const domain = ownDomain(client);
  // Moderators can't ban or unban members, or change who sees the list.
  const isMod = useStaffRole() === "mod";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [target, setTarget] = useState("");
  const [summary, setSummary] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [togglingVis, setTogglingVis] = useState(false);

  const load = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!client) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.admin.getBlocklists();
        setData(res?.[list] || { members: [] });
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("admin.noAdminAccess")
            : e?.message || t("admin.blocklist.couldntLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, list, t]
  );

  useEffect(() => {
    setEditingId(null);
    load();
  }, [load]);

  function confirmBan(name, then) {
    Alert.alert(t("admin.ban.title", { name }), banMessage(name), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("admin.ban"), style: "destructive", onPress: then },
    ]);
  }

  async function add(withBan = false) {
    // Named `parsed`, not `t`: shadowing the i18n `t` made every validation
    // message below throw "t is not a function" on a bad target.
    const parsed = parseTarget(target);
    setAddError(null);
    if (!parsed) {
      setAddError(
        list === "blocked"
          ? t("admin.blocklist.enterServerOrPerson")
          : t("admin.blocklist.enterServer")
      );
      return;
    }
    if (list === "defederated" && parsed.kind !== "server") {
      setAddError(t("admin.blocklist.onlyServersDefed"));
      return;
    }
    const isLocalPerson = parsed.kind === "person" && parsed.domain === domain;
    if (isLocalPerson && isMod) {
      setAddError(t("admin.ban.modCantBan"));
      return;
    }
    if (isLocalPerson && !withBan) {
      confirmBan(parsed.id, () => add(true));
      return;
    }
    setAdding(true);
    try {
      await client.admin.addToBlocklist({
        list,
        target: target.trim(),
        summary: summary.trim() || undefined,
        confirmBan: withBan,
      });
      setTarget("");
      setSummary("");
      await load({ isRefresh: true });
    } catch (e) {
      if (isConflict(e) && !withBan && list === "blocked") {
        confirmBan(parsed.id, () => add(true));
      } else {
        setAddError(e?.message || t("admin.blocklist.couldntAdd"));
      }
    } finally {
      setAdding(false);
    }
  }

  async function saveSummary(member, text) {
    try {
      const res = await client.admin.updateBlocklistEntry({ list, id: member.id, summary: text });
      const next = res?.summary ?? (text || null);
      setData((d) => ({
        ...d,
        members: (d?.members || []).map((m) => (m.id === member.id ? { ...m, summary: next } : m)),
      }));
      setEditingId(null);
    } catch (e) {
      Alert.alert(t("admin.blocklist.couldntSave"), e?.message || t("admin.pleaseTryAgain"));
    }
  }

  function remove(member) {
    const banned = list === "blocked" && member.type === "Person" && domainOf(member.id) === domain;
    Alert.alert(
      t("admin.removeNameQ", { name: member.name || member.id }),
      banned
        ? t("admin.blocklist.removeBannedMsg")
        : list === "defederated"
        ? t("admin.blocklist.removeDefedMsg")
        : t("admin.blocklist.removeBlockedMsg"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.remove"),
          style: "destructive",
          onPress: async () => {
            try {
              await client.admin.removeFromBlocklist({ list, id: member.id });
              setEditingId(null);
              setData((d) => ({ ...d, members: (d?.members || []).filter((m) => m.id !== member.id) }));
            } catch (e) {
              Alert.alert(t("admin.blocklist.couldntRemove"), e?.message || t("admin.pleaseTryAgain"));
            }
          },
        },
      ]
    );
  }

  async function setVisibility(isPublic) {
    setTogglingVis(true);
    try {
      const res = await client.admin.setBlocklistVisibility({ list, isPublic });
      setData((d) => ({ ...d, isPublic: res?.isPublic ?? isPublic }));
    } catch (e) {
      Alert.alert(t("admin.blocklist.couldntChange"), e?.message || t("admin.pleaseTryAgain"));
    } finally {
      setTogglingVis(false);
    }
  }

  function onToggleVisibility(next) {
    if (!next) {
      setVisibility(false);
      return;
    }
    Alert.alert(
      t("admin.blocklist.makePublicTitle"),
      t("admin.blocklist.makePublicMsg"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("admin.blocklist.makePublic"), onPress: () => setVisibility(true) },
      ]
    );
  }

  const members = data?.members || [];

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 96 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ isRefresh: true })} />}
    >
      <View className="px-5 pt-4">
        <Text className="font-ui text-sm text-base-content/65 leading-5 mb-4">{t(copy.explain)}</Text>

        {/* Add */}
        <View className="border-2 border-base-300 p-4 mb-5">
          <Label>{list === "blocked" ? t("admin.blocklist.personOrServer") : t("admin.server")}</Label>
          <TextInput
            value={target}
            onChangeText={setTarget}
            accessibilityLabel={list === "blocked" ? t("admin.blocklist.personOrServer") : t("admin.server")}
            placeholder={copy.placeholder ? t(copy.placeholder) : "example.org"}
            placeholderTextColor={ink(0.35)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            className={`${inputCls} mb-3`}
          />
          <Label>{t("admin.reasonOptional")}</Label>
          <TextInput
            value={summary}
            onChangeText={setSummary}
            accessibilityLabel={t("admin.reasonOptional")}
            placeholder={t("admin.blocklist.reasonPlaceholderAddApp")}
            placeholderTextColor={ink(0.35)}
            className={`${inputCls} mb-3`}
          />
          {addError ? <Text className="font-ui text-xs text-error mb-3">{addError}</Text> : null}
          <Pressable
            onPress={() => add(false)}
            disabled={adding || !target.trim()}
            android_ripple={{ color: "rgba(0,0,0,0.08)" }}
            accessibilityRole="button"
            accessibilityLabel={t("common.add")}
            accessibilityState={{ disabled: adding || !target.trim(), busy: adding }}
            className={`flex-row items-center justify-center py-3 bg-primary ${
              adding || !target.trim() ? "opacity-40" : ""
            }`}
          >
            {adding ? (
              <ActivityIndicator size="small" color="#FAF4E8" />
            ) : (
              <>
                <Plus size={14} color="#FAF4E8" strokeWidth={2} />
                <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content ms-1.5">
                  {t("common.add")}
                </Text>
              </>
            )}
          </Pressable>
        </View>

        {loading ? (
          <View className="py-16 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <Text className="font-ui text-sm text-error py-6">{error}</Text>
        ) : (
          <>
            {list === "blocked" ? (
              <View className="flex-row items-center py-3 mb-2 border-y border-base-200">
                <View className="flex-1 me-3">
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content">
                    {data?.isPublic ? t("admin.public") : t("admin.private")}
                  </Text>
                  <Text className="font-ui text-xs text-base-content/55 mt-0.5">
                    {data?.isPublic
                      ? t("admin.blocklist.publicHintApp")
                      : t("admin.blocklist.privateHintApp")}
                  </Text>
                </View>
                {isMod ? null : (
                  <Switch
                    value={!!data?.isPublic}
                    onValueChange={onToggleVisibility}
                    disabled={togglingVis}
                    accessibilityLabel={t("admin.blocklist.publicSwitch")}
                  />
                )}
              </View>
            ) : null}

            <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/50 mt-2 mb-1">
              {t("admin.blocklist.onListCount", { count: members.length })}
            </Text>
            {members.length === 0 ? (
              <View className="border-y border-base-200 py-5 items-center">
                <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/45">
                  {t(copy.empty)}
                </Text>
              </View>
            ) : (
              <View className="border-t border-base-200">
                {members.map((m) => (
                  <MemberRow
                    key={m.id}
                    member={m}
                    list={list}
                    domain={domain}
                    editing={editingId === m.id}
                    onEdit={(mem) => setEditingId(mem.id)}
                    onCancel={() => setEditingId(null)}
                    onSave={saveSummary}
                    onRemove={remove}
                    canRemove={!(isMod && m.type === "Person" && domainOf(m.id) === domain)}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}
