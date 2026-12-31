import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Route-level skeleton for /subjects/[subject] (spec 032 SPLIT-2, #544).
 * Mirrors the dashboard's real geometry — back button, hero card, stats row,
 * lecture-card grid — so the server render streams a layout-matched frame
 * instead of a blank main area.
 */
export default function SubjectLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8" aria-hidden="true">
      <div className="space-y-12 pb-12">
        <div className="flex justify-start">
          <Skeleton className="h-12 w-40 rounded-2xl" />
        </div>

        <div className="modern-card p-4 sm:p-10 rounded-3xl sm:rounded-[2.5rem]">
          <div className="p-2 sm:p-10">
            <div className="flex flex-col lg:flex-row gap-6 sm:gap-8 items-center lg:items-start justify-between">
              <div className="flex-1 space-y-4 sm:space-y-6 w-full">
                <Skeleton className="h-8 w-36 rounded-xl" />
                <Skeleton className="h-10 sm:h-14 w-3/4 rounded-xl" />
                <Skeleton className="h-5 w-1/2 rounded-md" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-5/6 rounded-md" />
                </div>
              </div>
              <Skeleton className="h-32 w-32 sm:h-40 sm:w-40 rounded-full shrink-0" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2 rounded-[1.5rem] sm:rounded-[2rem] bg-slate-200/70 dark:bg-white/10 p-5 sm:p-6 min-h-[168px]">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <Skeleton className="mt-4 h-5 w-1/2 rounded-md" />
          </div>
          <div className="rounded-[1.5rem] sm:rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 min-h-[168px]">
            <Skeleton className="mx-auto h-10 w-10 rounded-xl" />
            <Skeleton className="mx-auto mt-4 h-6 w-1/2 rounded-md" />
          </div>
          <div className="rounded-[1.5rem] sm:rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 min-h-[168px]">
            <Skeleton className="mx-auto h-10 w-10 rounded-xl" />
            <Skeleton className="mx-auto mt-4 h-6 w-1/2 rounded-md" />
          </div>
        </div>

        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
            <div className="space-y-2">
              <Skeleton className="h-3 w-32 rounded-md" />
              <Skeleton className="h-8 w-56 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className="rounded-[2.5rem] border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 h-[232px]"
              >
                <Skeleton className="mb-6 h-14 w-14 rounded-2xl" />
                <Skeleton className="mb-3 h-6 w-2/3 rounded-md" />
                <Skeleton className="mb-2 h-4 w-full rounded-md" />
                <Skeleton className="h-4 w-1/2 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
