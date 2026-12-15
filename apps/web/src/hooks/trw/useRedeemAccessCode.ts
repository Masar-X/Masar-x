import { createClient } from '@/lib/supabase/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';

export default function useRedeemAccessCode() {
  const supabase = createClient();
  const queryClient = useQueryClient();
  // #421: the membership key is user-scoped, so invalidation targets this
  // user's entry instead of every account cached in the tab.
  const { user } = useAuth();
  const userId = user?.id ?? null;

  return useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await supabase.rpc('trw_redeem_access_code', {
        p_code: code,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trw-membership', userId] });
    },
  });
}
