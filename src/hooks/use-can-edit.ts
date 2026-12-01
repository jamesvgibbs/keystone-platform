"use client";

import { useUser } from "@clerk/nextjs";
import { api } from "../../convex/_generated/api";
import { canEdit } from "../../convex/lib/permissions";
import { useAuthedQuery } from "./use-authed-query";

export function useCanEdit() {
  const { user } = useUser();
  const org = useAuthedQuery(api.organizations.getCurrent, {});
  const member = useAuthedQuery(api.users.getCurrent, {});
  return Boolean(org && user && (org.ownerId === user.id || (member?.role && canEdit(member.role))));
}
