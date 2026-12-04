export function PlanesSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      aria-busy="true"
    >
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="h-[360px] animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="flex items-center justify-between">
            <div className="h-5 w-20 rounded-full bg-slate-200/80" />
            <div className="h-8 w-20 rounded-lg bg-slate-100" />
          </div>
          <div className="mt-4 flex items-center gap-3.5">
            <div className="size-12 rounded-xl bg-slate-200/80" />
            <div className="space-y-2">
              <div className="h-3 w-20 rounded bg-slate-100" />
              <div className="h-5 w-32 rounded bg-slate-200/90" />
            </div>
          </div>
          <div className="mt-4 h-8 w-36 rounded bg-slate-200/90" />
          <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex justify-between">
                <div className="h-3.5 w-28 rounded bg-slate-100" />
                <div className="h-3.5 w-20 rounded bg-slate-200/70" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
