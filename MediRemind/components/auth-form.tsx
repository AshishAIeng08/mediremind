"use client";

import { createClient } from "@/lib/supabase/client";
import { HeartPulse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Only the credential/existence signal is genericized, so the form never
// confirms whether an email is registered. Actionable errors pass through.
function authErrorMessage(error: unknown): string {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  if (code === "email_not_confirmed")
    return "Please confirm your email address. Check your inbox for the link.";
  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    status === 429
  )
    return "Too many attempts. Please wait a moment and try again.";
  if (code === "weak_password")
    return "Choose a stronger password with at least 6 characters.";
  if (code === "invalid_credentials") return "Invalid email or password.";
  return "Something went wrong. Please try again.";
}

export function AuthForm({ mode }: { mode: "login" | "sign-up" }) {
  const isLogin = mode === "login";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!isLogin && password !== repeat) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        router.push("/");
        router.refresh();
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo:
              process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ??
              `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        router.push("/auth/sign-up-success");
      }
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <HeartPulse aria-hidden="true" />
          MediRemind
        </div>
        <h1>{isLogin ? "Welcome back" : "Create your account"}</h1>
        <p>
          {isLogin
            ? "Sign in to see your medication schedule."
            : "Your schedule is private to your account."}
        </p>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          minLength={6}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {!isLogin && (
          <>
            <label htmlFor="repeat">Repeat password</label>
            <input
              id="repeat"
              type="password"
              autoComplete="new-password"
              required
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          </>
        )}
        {error && (
          <p role="alert" className="auth-error">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={loading}>
          {loading
            ? isLogin
              ? "Signing in..."
              : "Creating account..."
            : isLogin
              ? "Sign in"
              : "Sign up"}
        </button>
        <p className="auth-switch">
          {isLogin ? "No account yet? " : "Already have an account? "}
          <Link href={isLogin ? "/auth/sign-up" : "/auth/login"}>
            {isLogin ? "Sign up" : "Sign in"}
          </Link>
        </p>
      </form>
    </main>
  );
}
