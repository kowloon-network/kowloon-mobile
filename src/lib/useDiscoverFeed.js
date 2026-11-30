// useDiscoverFeed -- the Discover feed (GET /discover/feed via
// client.feeds.getDiscoverFeed).
//
// The first request has no params: the server picks a shuffle seed and an
// anchor time and returns them. Later pages echo the response's `next` back
// ({ seed, anchor, page }) so paging stays stable; `next: null` is the end.
// refresh() starts a brand-new shuffle (pull-to-refresh).
//
// Items are { kind, post|group|circle|person|posts, pick? } -- rendered by
// DiscoverFeedItem. Not cached on disk: every visit is a new shuffle.

import { useCallback, useEffect, useRef, useState } from "react";
import { mergeDiscoverItems } from "@kowloon/client";
import { useActiveClient } from "./useActiveClient.js";

export function useDiscoverFeed({ enabled = true, accountId } = {}) {
  const client = useActiveClient();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const next = useRef(null);
  const inFlight = useRef(false);
  // Every fetch takes a number; only the latest one may apply its result
  // (a slow page for a previous shuffle or account must not land here).
  const generation = useRef(0);

  const fetchPage = useCallback(
    async (mode) => {
      if (!client) return;
      if (mode === "more" && (inFlight.current || !next.current)) return;
      const myGen = ++generation.current;
      inFlight.current = true;
      if (mode === "initial") setLoading(true);
      else if (mode === "refresh") setRefreshing(true);
      else setLoadingMore(true);
      setError(null);
      try {
        const res = await client.feeds.getDiscoverFeed(mode === "more" ? next.current : {});
        if (myGen !== generation.current) return;
        const page = Array.isArray(res?.items) ? res.items : [];
        next.current = res?.next || null;
        setItems((prev) => (mode === "more" ? mergeDiscoverItems(prev, page) : mergeDiscoverItems([], page)));
      } catch (e) {
        if (myGen !== generation.current) return;
        setError(e?.message || "error");
        next.current = null;
      } finally {
        if (myGen === generation.current) {
          inFlight.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [client]
  );

  useEffect(() => {
    generation.current++;
    inFlight.current = false;
    next.current = null;
    setItems([]);
    setError(null);
    setLoading(false);
    setRefreshing(false);
    setLoadingMore(false);
    if (!client || !enabled) return;
    fetchPage("initial");
  }, [client, enabled, accountId, fetchPage]);

  const refresh = useCallback(() => fetchPage("refresh"), [fetchPage]);
  const loadMore = useCallback(() => {
    if (!loading && !refreshing) fetchPage("more");
  }, [fetchPage, loading, refreshing]);

  // A post deleted from its card (own posts never appear here, but an admin
  // may delete someone else's).
  const removePost = useCallback((postId) => {
    setItems((prev) => prev.filter((it) => !(it.kind === "post" && it.post?.id === postId)));
  }, []);

  return { items, loading, loadingMore, refreshing, error, refresh, loadMore, removePost, hasMore: !!next.current };
}
