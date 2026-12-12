import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-[28px] leading-9">Page not found</h1>
      <p className="mt-2 mb-6 text-ink-2">It may have been moved, or the link may be wrong.</p>
      <Link className="btn btn-primary" href="/">
        Go home
      </Link>
    </main>
  );
}
