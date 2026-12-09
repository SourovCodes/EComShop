import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

/**
 * The admin's cache of API answers. Route loaders fill it before a page
 * renders, and saving something marks the matching lists stale.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A 4xx won't change by asking again; network errors and 5xx may.
      retry: (failures, error) =>
        failures < 2 &&
        !(error instanceof ApiError && error.status < 500 && error.status > 0),
    },
  },
});
