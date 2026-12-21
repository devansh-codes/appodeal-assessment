/**
 * Landing route for email-confirmation links (aitaskmanager://auth/callback).
 *
 * AuthProvider reads the session from the link. This screen only gives the
 * router a match for the URL, then hands off: the route guards take a
 * signed-in user to their tasks, and anyone else to sign in, where a link
 * error (if any) is shown.
 */
import { Redirect } from "expo-router";
import { LoadingView } from "@/components/ui/state-views";
import { useAuth } from "@/features/auth/auth-provider";

export default function AuthCallbackScreen() {
  const { session, isLoading } = useAuth();
  if (isLoading) return <LoadingView />;
  return <Redirect href={session ? "/" : "/sign-in"} />;
}
