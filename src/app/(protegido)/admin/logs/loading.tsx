import { Skeleton } from '@/components/ui/skeleton';

export default function CarregandoLogs() {
  return (
    <>
      <div className="mb-6 space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <Skeleton className="mb-4 h-8 w-72" />
      <Skeleton className="mb-4 h-24 w-full rounded-lg" />

      <div className="space-y-2 rounded-lg border p-3">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    </>
  );
}
