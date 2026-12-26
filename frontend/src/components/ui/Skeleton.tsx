export function CardSkeleton() {
  return (
    <div
      className="rounded-2xl aevyra-glass-surface overflow-hidden"
      aria-hidden="true"
    >
      <div className="aspect-[4/3] aevyra-shimmer" />
      <div className="p-4 space-y-3">
        <div className="h-3 w-28 rounded-full aevyra-shimmer" />
        <div className="h-5 w-40 rounded-full aevyra-shimmer" />
        <div className="h-4 w-full rounded-full aevyra-shimmer" />
      </div>
    </div>
  );
}
