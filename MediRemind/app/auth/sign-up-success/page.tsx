import Link from "next/link";

export default function Page() {
  return (
    <main className="auth">
      <div className="auth-card">
        <h1>Check your email</h1>
        <p>
          We sent a confirmation link. Confirm your email address, then sign in
          to open your schedule.
        </p>
        <Link href="/auth/login" className="primary auth-link">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
