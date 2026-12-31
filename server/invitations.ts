import { createHash, timingSafeEqual } from "node:crypto";

export type CloudInvitation = {
  code: string;
  hash: string;
  url: string;
  displayUrl: string;
  qr: string;
  expiresAt: number;
  revoked: boolean;
};

export type InvitationAccess = "ok" | "invalid" | "expired";

const digest = (code: string) =>
  createHash("sha256").update(code).digest("hex");

export const invitationUrl = (
  origin: string,
  code: string,
  display = false,
) => {
  const url = new URL(display ? "/display" : "/", origin);
  url.searchParams.set("room", code);
  return url.toString();
};

export function makeInvitation(
  code: string,
  origin: string,
  qr: string,
  now: number,
  ttlMs: number,
): CloudInvitation {
  return {
    code,
    hash: digest(code),
    url: invitationUrl(origin, code),
    displayUrl: invitationUrl(origin, code, true),
    qr,
    expiresAt: now + ttlMs,
    revoked: false,
  };
}

export function authorizeInvitation(
  invitation: CloudInvitation | null,
  candidate: unknown,
  now: number,
): InvitationAccess {
  if (
    !invitation ||
    invitation.revoked ||
    typeof candidate !== "string" ||
    candidate.length > 32
  )
    return "invalid";
  const actual = Buffer.from(digest(candidate.trim().toUpperCase()), "hex");
  const expected = Buffer.from(invitation.hash, "hex");
  if (!timingSafeEqual(actual, expected)) return "invalid";
  return now >= invitation.expiresAt ? "expired" : "ok";
}
