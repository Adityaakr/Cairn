import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap" style={{ paddingBottom: "var(--band)" }}>
      <div className="head">
        <h1>No stone here</h1>
        <p className="lead">This page or record doesn’t exist. It may have been renamed, or the link lost a few letters.</p>
        <div className="actions">
          <Link className="btn" href="/search">
            Search the records
          </Link>
        </div>
      </div>
    </div>
  );
}
