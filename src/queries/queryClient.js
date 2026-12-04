import { QueryClient } from '@tanstack/react-query';

// One cache for the whole app (in memory only: customer data is not written to the browser's
// storage). Lists are shared by every screen and both Dual Bill panels, so they are downloaded
// once and shown at once when a screen is opened again; a quiet refresh keeps them current.
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30 * 1000,         // fresh for 30 s: opening a screen again shows the cached copy
            gcTime: 30 * 60 * 1000,       // unused data is kept for 30 min
            retry: 1,
            refetchOnWindowFocus: true,
        },
    },
});
