export function CustomerReviewSkeleton() {
  return (
    <main
      className="min-h-screen bg-[#FDFCFB] p-4 text-slate-900 antialiased sm:p-6"
      aria-busy="true"
    >
      <span role="status" className="sr-only">
        Loading review stand details
      </span>
      <div className="mx-auto max-w-xl space-y-4" aria-hidden="true">
        <div className="h-9 w-20 rounded-xl bg-slate-200" />
        <section className="space-y-5 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-7">
          <div className="space-y-2">
            <div className="h-6 w-2/3 rounded-lg bg-slate-200" />
            <div className="h-4 w-1/3 rounded-lg bg-slate-100" />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="h-12 rounded-xl bg-slate-100" />
            ))}
          </div>
          <div className="space-y-3">
            <div className="h-4 w-40 rounded-lg bg-slate-200" />
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-10 rounded-xl bg-slate-100" />
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <div className="h-4 w-32 rounded-lg bg-slate-200" />
            <div className="h-24 rounded-2xl bg-slate-100" />
          </div>
        </section>
      </div>
    </main>
  );
}
