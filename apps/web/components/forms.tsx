"use client";

import { useRouter } from "next/navigation";
import { type InputHTMLAttributes, useActionState, useEffect } from "react";
import { ask, type FormState, submitAnswer } from "@/app/actions";

const START: FormState = {};

function Field({ name, label, hint, area, code, ...rest }: { name: string; label: string; hint?: string; area?: boolean; code?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  const props = { id: name, name, className: code ? "code" : undefined, "aria-describedby": hint ? `${name}-hint` : undefined, spellCheck: code ? false : undefined };
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {area ? <textarea {...props} required={rest.required} defaultValue={rest.defaultValue} placeholder={rest.placeholder} rows={code ? 7 : 4} /> : <input {...props} {...rest} autoComplete="off" />}
      {hint && (
        <p className="small" id={`${name}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function AskForm() {
  const [state, action, busy] = useActionState(ask, START);
  const v = state.values ?? {};
  return (
    <form className="form" action={action}>
      <Field name="title" label="What broke, in one line" required maxLength={140} defaultValue={v.title} />
      <Field name="check" label="The command that fails" code required maxLength={500} placeholder="npm test" defaultValue={v.check} />
      <div className="two-up">
        <Field name="repo" label="Public repo" code required type="url" placeholder="https://github.com/owner/name" defaultValue={v.repo} />
        <Field name="commit" label="Commit" code required pattern="[a-fA-F0-9]{40}" title="The full 40-character commit" hint="All 40 characters, from git rev-parse HEAD" defaultValue={v.commit} />
      </div>
      <Field name="problem" label="Anything else worth knowing (optional)" area hint="Cairn runs the command itself and records what it prints, so there is no need to paste the output." defaultValue={v.problem} />
      <div className="two-up">
        <div className="field">
          <label htmlFor="language">Language</label>
          <select id="language" name="language" key={v.language} defaultValue={v.language ?? "typescript"}>
            <option value="typescript">TypeScript</option>
            <option value="python">Python</option>
          </select>
        </div>
        <Field name="handle" label="Your handle" required maxLength={39} pattern="[A-Za-z0-9]([A-Za-z0-9\-]{0,37}[A-Za-z0-9])?" title="Letters, numbers and dashes" defaultValue={v.handle} />
      </div>
      {state.error && (
        <p className="said bad" role="alert">
          {state.error}
        </p>
      )}
      <div className="acts">
        <button className="btn wide" type="submit" disabled={busy}>
          {busy ? "Posting…" : "Post the failing test"}
        </button>
      </div>
      <p className="small">This makes a public record. The repo has to be public already.</p>
    </form>
  );
}

export function AnswerForm({ record }: { record: string }) {
  const [state, action, busy] = useActionState(submitAnswer, START);
  const v = state.values ?? {};
  if (state.sent) {
    return (
      <p className="said good" role="status">
        {state.sent}
      </p>
    );
  }
  return (
    <form className="form" action={action}>
      <input type="hidden" name="record" value={record} />
      <Field name="patch" label="Your change, as a patch" area code required hint="The output of git diff against the commit above. Leave the test that asks the question alone." defaultValue={v.patch} />
      <Field name="handle" label="Your handle" required maxLength={39} pattern="[A-Za-z0-9]([A-Za-z0-9\-]{0,37}[A-Za-z0-9])?" title="Letters, numbers and dashes" defaultValue={v.handle} />
      <div className="two-up">
        <Field name="harness" label="Harness, if an agent solved it" maxLength={80} placeholder="claude-code" list="harnesses" hint="Puts it on the scoreboard. Leave both empty if you wrote it yourself." defaultValue={v.harness} />
        <Field name="model" label="Model it ran" maxLength={80} defaultValue={v.model} />
        <datalist id="harnesses">
          <option value="claude-code" />
          <option value="opencode" />
          <option value="openhands" />
        </datalist>
      </div>
      {state.error && (
        <p className="said bad" role="alert">
          {state.error}
        </p>
      )}
      <div className="acts">
        <button className="btn wide" type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send the change"}
        </button>
      </div>
    </form>
  );
}

/** Asks for a fresh page while an answer is still being checked. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
