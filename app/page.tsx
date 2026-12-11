import { AppClient } from "@/components/chat/app-client";

// The whole app is one client-rendered page (chats live in localStorage) with
// no in-app links, so there are no navigations for instant validation to check.
export const instant = false;

export default function Home() {
  return <AppClient />;
}
