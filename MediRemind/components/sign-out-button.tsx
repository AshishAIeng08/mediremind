"use client";

import { createClient } from "@/lib/supabase/client";
import { LogOut } from "lucide-react";

export function SignOutButton() {
  async function signOut() {
    await createClient().auth.signOut();
    window.location.assign("/auth/login");
  }
  return (
    <button className="demo" onClick={signOut}>
      <LogOut />
      Sign out
    </button>
  );
}
