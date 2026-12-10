import { cn } from '@/lib/utils';

interface RecordCodeProps {
  code?: string | null;
  className?: string;
}

const RecordCode = ({ code, className }: RecordCodeProps) => {
  if (!code) return null;

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center whitespace-nowrap rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 font-mono text-xs font-medium tracking-wide text-muted-foreground',
        className,
      )}
    >
      {code}
    </span>
  );
};

export default RecordCode;
