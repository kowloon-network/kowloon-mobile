// Pull-to-refresh for a screen that already has a load function: wire the
// returned pair into <RefreshControl refreshing={...} onRefresh={...} />.
// `reload` should refresh WITHOUT the full-screen spinner (the pull indicator
// is the feedback), so the content stays put while it updates.
import { useCallback, useState } from "react";

export function usePullRefresh(reload) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);
  return { refreshing, onRefresh };
}
