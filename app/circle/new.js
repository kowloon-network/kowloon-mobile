// Create a circle. Uploads the icon (if picked), creates the circle, then
// batch-adds any chosen members. Navigates to the new circle on success.

import { useState } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { CircleForm } from "../../src/components/circles/CircleForm.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { uploadFile } from "../../src/lib/uploadFile.js";
import { extractCircleId } from "../../src/lib/circles.js";

export default function NewCircle() {
  const router = useRouter();
  const client = useActiveClient();
  const { t } = useTranslation();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit({ name, description, to, iconAsset, members }) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      // 1. Upload a freshly-picked icon, if any.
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

      // 2. Create the circle.
      const res = await client.activities.createCircle({
        name,
        description: description || undefined,
        icon: iconUrl || undefined,
        to,
      });
      const newId = extractCircleId(res);

      // 3. Batch-add members.
      if (newId && members.length) {
        await client.activities.addToCircle({ circleId: newId, members });
      }

      if (newId) {
        router.replace(`/circle/${encodeURIComponent(newId)}`);
      } else {
        router.back();
      }
    } catch (e) {
      setError(e?.message || t("circle.createFailed"));
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("circle.newTitle")} />
      <CircleForm
        mode="create"
        submitting={submitting}
        error={error}
        onSubmit={handleSubmit}
        onCancel={() => router.back()}
      />
    </SafeAreaView>
  );
}
