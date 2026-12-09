import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * Shown when a page can't load, e.g. the API is restarting during a deploy:
 * full screen where there is no layout (sign-in, the whole app).
 */
export function RouteError(props: ErrorComponentProps) {
  return <RouteErrorMessage {...props} className="min-h-svh" />;
}

/** The same inside the signed-in layout, under its header. */
export function InlineRouteError(props: ErrorComponentProps) {
  return <RouteErrorMessage {...props} className="py-16" />;
}

function RouteErrorMessage({
  error,
  className,
}: ErrorComponentProps & { className: string }) {
  const router = useRouter();
  const message =
    error instanceof ApiError && error.status === 0
      ? error.message
      : 'Something went wrong while loading this page.';
  return (
    <div className={cn('flex items-center justify-center p-6', className)}>
      <div className="max-w-sm space-y-4 text-center">
        <h1 className="text-lg font-semibold">This page couldn't load</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button onClick={() => void router.invalidate()}>Try again</Button>
      </div>
    </div>
  );
}
