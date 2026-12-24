import Link from "next/link";

export default function Page() {
  return (
    <main className="auth">
      <div className="auth-card">
        <h1>Sign-in link problem</h1>
        <p>The link is invalid or has expired. Please try signing in again.</p>
        <Link href="/auth/login" className="primary auth-link">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
