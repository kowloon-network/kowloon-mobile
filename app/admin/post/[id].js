// Edit a server-announcement post (or delete it). 403s if the post wasn't
// created by this server.

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, HeaderButton } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { AdminPostForm } from "../../../src/components/admin/AdminPostForm.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { uploadFile } from "../../../src/lib/uploadFile.js";

function serverDomainOf(client) {
  return (client?.http?.baseUrl || "")
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "");
}

export default function EditAdminPost() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const { t } = useTranslation();

  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!client || !id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await client.admin.getPost({ postId: String(id) });
      const p = res?.post || res?.item || res || null;
      if (p?.image && typeof p.image === "string" && p.image.startsWith("file:")) {
        p.image = client.files.serveUrl(p.image);
      }
      setPost(p);
    } catch (e) {
      setLoadError(e?.message || t("adminContent.posts.couldNotLoadOne"));
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit({ type, title, source, tags, to, imageAsset, imageUrl }) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      let image = imageUrl;
      if (imageAsset?.uri) {
        const up = await uploadFile(client, {
          uri: imageAsset.uri,
          name: imageAsset.name,
          mimeType: imageAsset.mimeType,
          to,
          generateThumbnail: true,
        });
        image = up?.file?.url;
      }

      await client.admin.updatePost({
        postId: String(id),
        updates: { type, title, source, tags, to, image },
      });
      router.back();
    } catch (e) {
      setError(
        e?.status === 403 || e?.statusCode === 403
          ? t("adminContent.posts.onlyServer")
          : e?.message || t("adminContent.couldNotSaveChanges")
      );
      setSubmitting(false);
    }
  }

  function handleDelete() {
    Alert.alert(t("adminContent.posts.confirmDelete"), t("adminContent.restorableLater"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await client.admin.deletePost({ postId: String(id) });
            router.back();
          } catch (e) {
            Alert.alert(t("adminContent.couldNotDelete"), e?.message || t("adminContent.tryAgain"));
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("adminContent.posts.editPost")}
        right={post ? <HeaderButton label={t("common.delete")} onPress={handleDelete} /> : null}
      />

      {loading ? (
        <View className="py-20 items-center">
          <ActivityIndicator />
        </View>
      ) : loadError ? (
        <View className="py-20 items-center px-6">
          <Text className="font-ui text-base text-error text-center mb-4">{loadError}</Text>
          <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
        </View>
      ) : post ? (
        <AdminPostForm
          mode="edit"
          initialValues={post}
          serverDomain={serverDomainOf(client)}
          submitting={submitting}
          error={error}
          onSubmit={handleSubmit}
          onCancel={() => router.back()}
        />
      ) : null}
    </SafeAreaView>
  );
}
