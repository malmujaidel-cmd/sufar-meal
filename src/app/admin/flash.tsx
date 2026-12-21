type SP = Record<string, string | string[] | undefined>;
export const sp1 = (sp: SP, k: string) => {
  const v = sp[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
};
export function Flash({ sp }: { sp: SP }) {
  const ok = sp1(sp, "ok");
  const err = sp1(sp, "err");
  return (
    <>
      {ok ? <div className="msg ok" role="status">{ok}</div> : null}
      {err ? <div className="msg err" role="alert">{err}</div> : null}
    </>
  );
}
