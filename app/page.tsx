import { NakiliApp } from "@/components/nakili-app";
import { googleCalendarConfig } from "@/lib/google-calendar-server";

export default function HomePage() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  return <NakiliApp
    supabaseConfigured={supabaseConfigured}
    googleSignIn={supabaseConfigured && process.env.GOOGLE_SIGN_IN_ENABLED === "true"}
    calendarEnabled={supabaseConfigured && Boolean(googleCalendarConfig())}
  />;
}
