import Image from "next/image";
import { PageHead } from "@/components/page-head";
import { Button } from "@/components/ui";
import "./pages.css";

export default function NotFound() {
  return (
    <>
      <PageHead pill="404" title="No stone here" lead="This page or record doesn’t exist. It may have been renamed, or the link lost a few letters.">
        <Button href="/search">Search the records</Button>
      </PageHead>
      <section className="sec flat">
        <div className="in lost">
          <Image src="/art/mountain.webp" alt="" fill sizes="(max-width: 1320px) 100vw, 1320px" />
        </div>
      </section>
    </>
  );
}
