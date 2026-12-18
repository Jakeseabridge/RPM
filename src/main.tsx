import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import "./rpm/app/globals.css";
import Home from "./rpm/app/page";
import PortalPage from "./rpm/app/portal/page";
import SignIn from "./sign-in";
import { installApiBridge, LOCAL_TEST_EMAIL } from "./api-bridge";
import { configurationError, supabase } from "./supabase";

installApiBridge();

const isPortal = window.location.pathname.replace(import.meta.env.BASE_URL, "/").startsWith("/portal");

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (LOCAL_TEST_EMAIL) return <Home />; // local development test user
  if (configurationError) return <SignIn notice={configurationError} />;
  if (isPortal) return <PortalPage />; // customer / adjuster links: no RPM sign-in
  if (session === undefined) return null;
  if (!session) return <SignIn />;
  return <Home key={session.user.id} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
