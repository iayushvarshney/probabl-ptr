import { useId } from "react";

export function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-zinc-200 bg-white p-5">
      <div className="mb-3 flex min-h-8 items-center justify-between gap-2">
        {/* zinc-500, not 400: small uppercase labels need the 4.5:1 contrast. */}
        <h2 id={headingId} className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Shared input styling: hairline border, brand focus ring, clear disabled state. */
export const INPUT_CLASSES =
  "w-full rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-persian-blue focus:outline-none focus:ring-2 focus:ring-persian-blue/20 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:opacity-60";

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <span className="text-xs font-medium text-zinc-600">
      {label}
      {required && (
        <span className="ml-0.5 text-red-600" aria-hidden="true">
          *
        </span>
      )}
    </span>
  );
}

/** A single control with its label. Wrap exactly one input/select/textarea. */
export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <FieldLabel label={label} required={required} />
      {children}
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

/**
 * Labelled group for compound fields (tag lists, add/remove rows). Not a
 * <label>: a label containing buttons forwards clicks on its text to the
 * first button inside, which silently removed the first tag.
 */
export function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1 text-sm">
      <span id={labelId}>
        <FieldLabel label={label} />
      </span>
      {children}
    </div>
  );
}

export function Alert({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h1 className="mb-1 text-lg font-semibold text-persian-blue">{title}</h1>
      {children}
    </div>
  );
}
