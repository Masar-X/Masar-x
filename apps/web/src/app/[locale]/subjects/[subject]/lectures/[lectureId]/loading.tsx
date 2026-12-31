import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Route-level skeleton for /subjects/[subject]/lectures/[lectureId] (#544).
 * Mirrors LectureDetailView's geometry: back controls, hero banner, content
 * column and homework/exams column, so the lecture route never starts on a
 * blank main area while its server render resolves.
 */
export default function LectureDetailLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8" aria-hidden="true">
      <div className="space-y-8 pb-20">
        <div className="flex items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-2xl" />
          <Skeleton className="h-12 w-44 rounded-2xl" />
        </div>

        <div className="rounded-3xl sm:rounded-[3rem] bg-slate-900 dark:bg-slate-800 min-h-[250px] sm:min-h-[350px] flex items-center p-8 sm:p-12 lg:p-16">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-8 space-y-5">
              <Skeleton className="h-8 w-32 rounded-xl bg-white/10" />
              <Skeleton className="h-12 sm:h-16 w-3/4 rounded-xl bg-white/10" />
              <div className="flex gap-3 pt-2">
                <Skeleton className="h-9 w-24 rounded-2xl bg-white/10" />
                <Skeleton className="h-9 w-24 rounded-2xl bg-white/10" />
                <Skeleton className="h-9 w-24 rounded-2xl bg-white/10" />
              </div>
            </div>
            <div className="lg:col-span-4 w-full space-y-4">
              <Skeleton className="h-6 w-32 rounded-md bg-white/10" />
              <Skeleton className="h-5 w-full rounded-md bg-white/10" />
              <Skeleton className="h-5 w-full rounded-md bg-white/10" />
              <Skeleton className="h-5 w-full rounded-md bg-white/10" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-8 space-y-6">
            <div className="flex items-center gap-3">
              <Skeleton className="h-12 w-12 rounded-2xl" />
              <Skeleton className="h-8 w-56 rounded-lg" />
            </div>
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 sm:gap-6 p-4 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <Skeleton className="h-12 w-12 sm:h-16 sm:w-16 rounded-xl sm:rounded-[1.5rem]" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-5 w-1/2 rounded-md" />
                    <Skeleton className="h-4 w-full rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-4 space-y-6">
            <Skeleton className="h-8 w-40 rounded-lg" />
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-3xl" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
