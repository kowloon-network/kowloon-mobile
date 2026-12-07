// Group helpers — visibility + RSVP labels, mirroring the server's enums.

export function groupVisibilityLabel(to, serverDomain) {
  if (to === "@public") return "Public";
  if (serverDomain && to === `@${serverDomain}`) return "Community";
  if (typeof to === "string" && to.startsWith("circle:")) return "Private circle";
  return "Private";
}

export function groupVisibilityOptions(serverDomain, serverName) {
  return [
    {
      value: "@public",
      label: "Public",
      summary: "Anyone on the network can find and join.",
    },
    {
      value: serverDomain ? `@${serverDomain}` : "@public",
      label: "Community",
      summary: `Visible to members of ${serverName || serverDomain || "this server"}.`,
    },
    // Groups are public or community only -- never circle-scoped (the
    // server refuses any other `to`).
  ];
}

// RSVP policy values match the Group.rsvpPolicy enum on the server.
export const RSVP_POLICIES = [
  {
    value: "open",
    label: "Open",
    summary: "Anyone who can see the group can join immediately.",
  },
  {
    value: "serverOpen",
    label: "Server-open",
    summary:
      "Server members join immediately; others need admin approval.",
  },
  {
    value: "serverApproval",
    label: "Server approval",
    summary: "Only members of this server can join, and each request needs approval.",
  },
  {
    value: "approvalOnly",
    label: "Approval only",
    summary: "Every join request needs admin approval.",
  },
  {
    value: "inviteOnly",
    label: "Invite only",
    summary: "No one can join without an admin's invitation.",
  },
];

export function rsvpPolicyLabel(value) {
  return RSVP_POLICIES.find((p) => p.value === value)?.label || "Open";
}

// Whether a non-member can request to join at all. `inviteOnly` groups accept
// no self-service joins — members are added by an admin — so no Join button is
// offered. Every other policy allows a join or a request-to-join.
export function canJoinGroup(rsvpPolicy) {
  return rsvpPolicy !== "inviteOnly";
}

// Whether a viewer's join click should send "Request" wording vs immediate
// "Join", based on policy + viewer locality. The server still enforces the
// real gate; this is just the button label.
export function joinNeedsApproval(rsvpPolicy, viewerIsLocal) {
  if (rsvpPolicy === "approvalOnly") return true;
  // serverApproval: every request needs approval (the server also refuses
  // remote users outright). Local viewers used to see "Join" here though the
  // server queued them for approval.
  if (rsvpPolicy === "serverApproval") return true;
  if (rsvpPolicy === "serverOpen" && !viewerIsLocal) return true;
  return false;
}
