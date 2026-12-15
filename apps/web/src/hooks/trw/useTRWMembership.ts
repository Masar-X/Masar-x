import { createClient } from '@/lib/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';

export default function useTRWMembership() {
  const supabase = createClient();
  // #421: a membership row belongs to exactly one identity, so the cache
  // entry is keyed by the signed-in user id. A sign-out or account switch can
  // then never serve the previous account's row from this tab's cache.
  const { user } = useAuth();
  const userId = user?.id ?? null;

  return useQuery({
    queryKey: ['trw-membership', userId],
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
    gcTime: 30 * 60 * 1000,   // Keep in memory for 30 minutes
    queryFn: async () => {
      if (!userId) return null;

      const { data, error } = await supabase
        .from('trw_memberships')
        .select(`*,
          plan:trw_plan_definitions(*)`)
        .eq('user_id', userId)
        .is('revoked_at', null)
        .or('expires_at.is.null,expires_at.gt.now()')
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });
}
