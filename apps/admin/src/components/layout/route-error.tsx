import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

/** Shown when a page can't load, e.g. the API is restarting during a deploy. */
export function RouteError({ error }: ErrorComponentProps) {
  const router = useRouter();
  const message =
    error instanceof ApiError && error.status === 0
      ? error.message
      : 'Something went wrong while loading this page.';
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="max-w-sm space-y-4 text-center">
        <h1 className="text-lg font-semibold">This page couldn't load</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button onClick={() => void router.invalidate()}>Try again</Button>
      </div>
    </div>
  );
}
