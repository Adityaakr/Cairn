"use client";

import { PageHead } from "@/components/page-head";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <PageHead pill="ERROR" title="This page broke" lead="Nothing you sent was lost. Load it again, and if it still breaks, the record behind it may be malformed.">
      <button className="btn" type="button" onClick={reset} data-scramble>
        <span>Load it again</span>
      </button>
    </PageHead>
  );
}
