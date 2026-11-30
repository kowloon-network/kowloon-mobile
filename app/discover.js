// /discover -- Discover is a view of the feed now (the feed selector's first
// option), not a screen of its own. Old links, deep links (kowloon://discover)
// and the "Discover" home-screen choice land on the feed showing it.

import { Redirect } from "expo-router";

export default function DiscoverRedirect() {
  return <Redirect href="/feed?view=discover" />;
}
