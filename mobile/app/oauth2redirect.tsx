import { Redirect } from "expo-router";

// Android sign-in completes inside the native Google account picker. A legacy
// callback URL cannot establish or replace a session.
export default function OAuth2RedirectScreen() {
  return <Redirect href="/" />;
}
