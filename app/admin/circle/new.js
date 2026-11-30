// Create a server-owned circle via the admin API.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { AdminCircleForm } from "../../../src/components/admin/AdminCircleForm.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { uploadFile } from "../../../src/lib/uploadFile.js";

function serverDomainOf(client) {
  return (client?.http?.baseUrl || "")
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "");
}

export default function NewAdminCircle() {
  const router = useRouter();
  const client = useActiveClient();
  const { t } = useTranslation();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit({ name, summary, to, iconAsset }) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      let iconUrl;
      if (iconAsset?.uri) {
        const up = await uploadFile(client, {
          uri: iconAsset.uri,
          name: iconAsset.name,
          mimeType: iconAsset.mimeType,
          to,
          generateThumbnail: true,
        });
        iconUrl = up?.file?.url;
      }

      const res = await client.admin.createCircle({
        name,
        summary,
        icon: iconUrl || undefined,
        to,
      });
      // A new circle is empty: open its page to add members.
      const newId = res?.circle?.id;
      if (newId) router.replace(`/circle/${encodeURIComponent(newId)}`);
      else router.back();
    } catch (e) {
      setError(e?.message || t("adminContent.circles.couldNotCreate"));
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("adminContent.circles.newCircle")} />
      <AdminCircleForm
        mode="create"
        serverDomain={serverDomainOf(client)}
        submitting={submitting}
        error={error}
        onSubmit={handleSubmit}
        onCancel={() => router.back()}
      />
    </SafeAreaView>
  );
}
