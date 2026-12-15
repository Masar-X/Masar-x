import { createClient } from '@/lib/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';

export default function useTRWProgress() {
  const supabase = createClient();
  // #421: progress is per user, so the entry is keyed by the signed-in id.
  const { user } = useAuth();
  const userId = user?.id ?? null;

  return useQuery({
    queryKey: ['trw-progress', userId],
    staleTime: 5 * 60 * 1000, // Standardized to 5 minutes
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      if (!userId) return [];

      const { data, error } = await supabase
        .from('trw_user_progress')
        .select('material_id, completed_at')
        .eq('user_id', userId);

      if (error) throw error;
      return data;
    },
  });
}
