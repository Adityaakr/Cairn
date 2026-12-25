"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="wrap" style={{ paddingBottom: "var(--band)" }}>
      <div className="head">
        <h1>This page broke</h1>
        <p className="lead">Nothing you sent was lost. Load it again, and if it still breaks, the record behind it may be malformed.</p>
        <div className="actions">
          <button className="btn" type="button" onClick={reset}>
            Load it again
          </button>
        </div>
      </div>
    </div>
  );
}
