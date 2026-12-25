import type { ReactNode } from "react";
import { DotField, DotStrip } from "./halftone";
import { Pill, Sep } from "./ui";

interface Props {
  pill?: string;
  title: string;
  lead?: ReactNode;
  /** The field of dots from the home page, for the pages that sell. The others get the lighter strip. */
  tall?: boolean;
  left?: boolean;
  children?: ReactNode;
}

const after = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

/** How every page but the home page opens. */
export function PageHead({ pill, title, lead, tall, left, children }: Props) {
  return (
    <section className={`sec page-head${tall ? " tall" : ""}${left ? " left" : ""}`}>
      <div className="in">
        {tall ? (
          <div className="hero-field">
            <DotField />
          </div>
        ) : (
          <div className="head-strip">
            <DotStrip />
          </div>
        )}
        <div className="hero-text">
          {pill && (
            <div className="lift">
              <Pill>{pill}</Pill>
            </div>
          )}
          <h1 className="lift" style={after(80)}>
            {title}
          </h1>
          {lead && (typeof lead === "string" ? <p className="lift" style={after(160)}>{lead}</p> : lead)}
        </div>
        {children && <div className="page-go">{children}</div>}
        <div className="page-end" />
        <Sep slim />
      </div>
    </section>
  );
}

/** The framed column the rest of a page sits in. */
export function Frame({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <section className="sec flat" id={id}>
      <div className="in">{children}</div>
    </section>
  );
}
